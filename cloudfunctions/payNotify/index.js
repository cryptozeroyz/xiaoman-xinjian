// 发货推送接收函数（事件函数 + 云接入 HTTP 路由）。
// 支付成功后微信后台把 XML POST 到本函数的 HTTP 地址（MP 后台 → 消息推送 里配置）。
// GET  = MP 保存配置时的 URL 验证（原样回 echostr）
// POST = 发货推送（明文模式：签名校验 → 幂等发货 → 回 ErrCode 0）
//
// 需要环境变量：
//   VP_PUSH_TOKEN  消息推送 Token（MP 后台配置消息推送时两边填一致）
const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const PRODUCTS = require('./products.json');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const PUSH_TOKEN = process.env.VP_PUSH_TOKEN || '';

// 明文模式签名：sha1(sort(token, timestamp, nonce) 拼接)
function checkSignature(query) {
  const { signature, timestamp, nonce } = query || {};
  if (!PUSH_TOKEN || !signature || !timestamp || !nonce) return false;
  const raw = [PUSH_TOKEN, String(timestamp), String(nonce)].sort().join('');
  return crypto.createHash('sha1').update(raw).digest('hex') === signature;
}

// 极简 XML 字段提取（推送结构固定，零依赖）
function xmlField(xml, tag) {
  const m = xml.match(new RegExp('<' + tag + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + tag + '>'));
  return m ? m[1].trim() : '';
}

function httpRes(body, contentType) {
  return {
    statusCode: 200,
    headers: { 'Content-Type': contentType || 'text/plain; charset=utf-8' },
    body,
  };
}
const SUCCESS_XML = '<xml><ErrCode>0</ErrCode><ErrMsg><![CDATA[success]]></ErrMsg></xml>';
const FAIL_XML = '<xml><ErrCode>1</ErrCode><ErrMsg><![CDATA[fail]]></ErrMsg></xml>';

// 发货逻辑与 pay 云函数保持一致（幂等：wx_order_id + 订单状态双重去重）
async function deliver(db, { outTradeNo, wxOrderId, openid, quantity }) {
  const orders = db.collection('orders');
  const _ = db.command;
  if (wxOrderId) {
    const dup = await orders.where({ wxOrderId, status: 'delivered' }).limit(1).get();
    if (dup.data.length) return { delivered: false, reason: 'duplicate_wx_order' };
  }
  const r = await orders.where({ outTradeNo }).limit(1).get();
  const order = r.data[0];
  if (!order) return { delivered: false, reason: 'not_found' };
  if (order.status === 'delivered') return { delivered: false, reason: 'duplicate' };

  const p = PRODUCTS[order.productKey];
  if (!p) return { delivered: false, reason: 'bad_product' };
  const qty = quantity || 1;

  const users = db.collection('users');
  const ur = await users.where({ _openid: openid }).limit(1).get();
  if (!ur.data.length) return { delivered: false, reason: 'no_user' };
  const user = ur.data[0];

  if (p.kind === 'credits') {
    await users.doc(user._id).update({ data: { credits: _.inc(p.credits * qty) } });
  } else if (p.kind === 'plus') {
    const now = Date.now();
    const cur = user.plusExpiresAt ? new Date(user.plusExpiresAt).getTime() : 0;
    const base = Math.max(now, cur);
    await users.doc(user._id).update({
      data: {
        plan: 'plus',
        plusExpiresAt: new Date(base + p.plusDays * 24 * 3600 * 1000),
        credits: _.inc((p.bonusCredits || 0) * qty),
      },
    });
  }

  await orders.doc(order._id).update({
    data: { status: 'delivered', wxOrderId: wxOrderId || '', deliveredAt: db.serverDate() },
  });
  await db.collection('usage_logs').add({
    data: {
      _openid: openid,
      feature: 'pay_deliver',
      detail: order.productKey,
      amount: order.amount,
      createdAt: db.serverDate(),
    },
  });
  return { delivered: true };
}

exports.main = async (event) => {
  // 云接入 HTTP 触发：兼容几种事件结构
  const method = (event.httpMethod || event.method || (event.requestContext && event.requestContext.http && event.requestContext.http.method) || '').toUpperCase();
  let query = event.queryStringParameters || event.queryString || event.query || {};
  if (typeof query === 'string') {
    query = Object.fromEntries(new URLSearchParams(query).entries());
  }
  let body = event.body || '';
  if (event.isBase64Encoded && body) body = Buffer.from(body, 'base64').toString('utf8');

  // GET：MP 保存消息推送配置时的 URL 有效性验证，原样返回 echostr
  if (method === 'GET') {
    if (checkSignature(query)) return httpRes(String(query.echostr || ''));
    return httpRes('invalid signature');
  }

  // POST：发货推送（明文模式）
  if (method === 'POST') {
    if (!checkSignature(query)) {
      console.error('推送签名校验失败', JSON.stringify(query));
      return httpRes(FAIL_XML, 'text/xml; charset=utf-8');
    }
    const eventName = xmlField(body, 'Event');
    if (eventName !== 'xpay_goods_deliver_notify') {
      return httpRes(SUCCESS_XML, 'text/xml; charset=utf-8'); // 非支付事件，回成功避免平台重试
    }
    const openid = xmlField(body, 'OpenId');
    const outTradeNo = xmlField(body, 'OutTradeNo');
    const wxOrderId = xmlField(body, 'MchOrderNo'); // 平台单号：跟踪/幂等以此为准
    const quantity = parseInt(xmlField(body, 'Quantity'), 10) || 1;
    try {
      const result = await deliver(cloud.database(), { outTradeNo, wxOrderId, openid, quantity });
      console.log('发货结果', outTradeNo, JSON.stringify(result));
      // not_found 可能是极端时序问题，回失败让平台重试（最多 15 次）；其余都回成功
      if (result.reason === 'not_found' || result.reason === 'no_user') {
        return httpRes(FAIL_XML, 'text/xml; charset=utf-8');
      }
      return httpRes(SUCCESS_XML, 'text/xml; charset=utf-8');
    } catch (e) {
      console.error('发货异常', outTradeNo, e);
      return httpRes(FAIL_XML, 'text/xml; charset=utf-8');
    }
  }

  return httpRes('ok');
};
