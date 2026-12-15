// 虚拟支付云函数（个人主体道具直购）：
// - createOrder：下单，生成 outTradeNo + signData + paySig + signature 返回给前端拉起支付
// - orderStatus：前端支付后轮询发货状态（发货由 payNotify 函数的推送完成）
// - 定时触发（每 5 分钟）：兜底查单，推送丢失时调用 xpay query_order 补发货
//
// 需要在云函数环境变量中配置（部署后由管理员填写）：
//   VP_OFFER_ID  虚拟支付商户号（MP 后台 → 虚拟支付 → 基本配置）
//   VP_APPKEY    现网 AppKey（同上）
//   WX_APPSECRET 小程序 AppSecret（MP 后台 → 开发管理 → 开发设置）
const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const https = require('https');
const PRODUCTS = require('./products.json');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const OFFER_ID = process.env.VP_OFFER_ID || '';
const APPKEY = process.env.VP_APPKEY || '';
const APPSECRET = process.env.WX_APPSECRET || '';

// ---------- 签名（严格按官方文档 5.5 节，两套签名都是 HMAC-SHA256） ----------
function hmacSha256(keyHexOrRaw, msg) {
  return crypto.createHmac('sha256', keyHexOrRaw).update(msg, 'utf8').digest('hex');
}
// 支付签名：HMAC(AppKey, uri + '&' + postBody)。C 端下单 uri 固定为 requestVirtualPayment
function calcPaySig(uri, postBody) {
  return hmacSha256(APPKEY, uri + '&' + postBody);
}
// 用户态签名：HMAC(sessionKey, signData 原文)
function calcSignature(postBody, sessionKey) {
  return hmacSha256(sessionKey, postBody);
}

// ---------- 极简 HTTPS/JSON 工具（零依赖） ----------
function httpsJson(method, url, body) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method,
        headers: data
          ? { 'Content-Type': 'application/json', 'Content-Length': data.length }
          : {},
        timeout: 8000,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch (e) {
            reject(new Error('bad json: ' + raw.slice(0, 200)));
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    if (data) req.write(data);
    req.end();
  });
}

// 通过 wx.login 的 code 换取 sessionKey（用户态签名的密钥）
async function getSessionKey(appid, loginCode) {
  const r = await httpsJson(
    'GET',
    `https://api.weixin.qq.com/sns/jscode2session?appid=${appid}&secret=${APPSECRET}&js_code=${encodeURIComponent(loginCode)}&grant_type=authorization_code`
  );
  if (!r || !r.session_key) throw new Error('code2session failed: ' + JSON.stringify(r));
  return r.session_key;
}

// 稳定版 access_token（模块级缓存，有效期内复用）
let _tokenCache = { token: '', expireAt: 0 };
async function getAccessToken(appid) {
  if (_tokenCache.token && Date.now() < _tokenCache.expireAt) return _tokenCache.token;
  const r = await httpsJson('POST', 'https://api.weixin.qq.com/cgi-bin/stable_token', {
    grant_type: 'client_credential',
    appid,
    secret: APPSECRET,
    force_refresh: false,
  });
  if (!r || !r.access_token) throw new Error('stable_token failed: ' + JSON.stringify(r));
  _tokenCache = { token: r.access_token, expireAt: Date.now() + (r.expires_in - 300) * 1000 };
  return r.access_token;
}

// ---------- 发货（payNotify 与本函数的兜底查单共用同一逻辑；幂等） ----------
async function deliver(db, { outTradeNo, wxOrderId, openid, quantity }) {
  const orders = db.collection('orders');
  const _ = db.command;
  // 幂等第一道：同一平台单号（wx_order_id）已发货过，直接跳过
  if (wxOrderId) {
    const dup = await orders.where({ wxOrderId, status: 'delivered' }).limit(1).get();
    if (dup.data.length) return { delivered: false, reason: 'duplicate_wx_order' };
  }
  const r = await orders.where({ outTradeNo }).limit(1).get();
  const order = r.data[0];
  if (!order) return { delivered: false, reason: 'not_found' };
  // 幂等第二道：订单已发货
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
    // 会员：在现有有效期上顺延（没过期就续期），并发放每月赠送积分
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

// ---------- 兜底：查单补发货 ----------
async function queryAndDeliver(db, appid, order) {
  const token = await getAccessToken(appid);
  const postBody = JSON.stringify({ openid: order._openid, env: 0, order_id: order.outTradeNo });
  const paySig = calcPaySig('/xpay/query_order', postBody);
  const body = JSON.parse(postBody);
  body.pay_sig = paySig;
  const r = await httpsJson(
    'POST',
    `https://api.weixin.qq.com/xpay/query_order?access_token=${token}`,
    body
  );
  // 已支付（order_state === 1 为已支付；字段名以平台返回为准，日志留底便于核对）
  console.log('query_order 返回', order.outTradeNo, JSON.stringify(r).slice(0, 500));
  const o = r && (r.order || r.data || {});
  const paid =
    (r && r.errcode === 0 && o.order_state === 1) ||
    (r && r.errcode === 0 && (o.pay_state === 'PAID' || o.state === 'PAID'));
  if (paid) {
    return deliver(db, {
      outTradeNo: order.outTradeNo,
      wxOrderId: o.wx_order_id || o.order_id || '',
      openid: order._openid,
      quantity: o.quantity || 1,
    });
  }
  return { delivered: false, reason: 'unpaid' };
}

exports.main = async (event) => {
  const db = cloud.database();
  const _ = db.command;
  const { OPENID, APPID } = cloud.getWXContext();

  // ---------- 定时触发：每 5 分钟兜底查单（推送丢失时补发货） ----------
  if (event && event.Type === 'timer') {
    if (!APPKEY) return { msg: 'VP_APPKEY 未配置，跳过' };
    const since = new Date(Date.now() - 30 * 60 * 1000); // 只查 30 分钟内的单
    const before = new Date(Date.now() - 2 * 60 * 1000); // 下单 2 分钟后再查，避开支付进行中
    const pending = await db
      .collection('orders')
      .where({ status: 'pending', createdAt: _.gte(since).and(_.lte(before)) })
      .limit(20)
      .get();
    const results = [];
    for (const order of pending.data) {
      try {
        results.push(await queryAndDeliver(db, APPID, order));
      } catch (e) {
        console.error('兜底查单失败', order.outTradeNo, e);
      }
    }
    return { checked: pending.data.length, results };
  }

  // ---------- 下单 ----------
  if (event.action === 'createOrder') {
    if (!OPENID) return { code: 401, message: 'no wx context' };
    const p = PRODUCTS[event.productKey];
    if (!p) return { code: 400, message: '商品不存在' };
    if (!OFFER_ID || !APPKEY || !APPSECRET || !p.productId) {
      return { code: 503, message: '支付功能正在开通中，请稍后再来' };
    }
    const sessionKey = await getSessionKey(APPID, String(event.loginCode || ''));
    // outTradeNo：8-32 位、唯一、不能以下划线开头
    const outTradeNo =
      'T' + Date.now() + String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
    await db.collection('orders').add({
      data: {
        _openid: OPENID, // 云函数端必须显式写，否则查不到
        outTradeNo,
        productKey: event.productKey,
        productId: p.productId,
        amount: p.price,
        status: 'pending',
        createdAt: db.serverDate(),
      },
    });
    // signData 的字段与顺序固定，序列化后不再改动（签名与发送必须同一字符串）
    const signData = JSON.stringify({
      offerId: OFFER_ID,
      buyQuantity: 1,
      env: 0, // 固定 0（现网）
      currencyType: 'CNY',
      productId: p.productId,
      goodsPrice: p.price, // 单位：分
      outTradeNo,
      attach: JSON.stringify({ productKey: event.productKey }), // 透传，发货时原样返回
    });
    return {
      code: 0,
      data: {
        outTradeNo,
        payData: {
          mode: 'short_series_goods', // 道具直购
          signData,
          paySig: calcPaySig('requestVirtualPayment', signData),
          signature: calcSignature(signData, sessionKey),
        },
      },
    };
  }

  // ---------- 前端轮询发货状态 ----------
  if (event.action === 'orderStatus') {
    if (!OPENID) return { code: 401, message: 'no wx context' };
    const r = await db
      .collection('orders')
      .where({ _openid: OPENID, outTradeNo: String(event.outTradeNo || '') })
      .limit(1)
      .get();
    const order = r.data[0];
    return {
      code: 0,
      data: {
        status: order ? order.status : 'pending',
        productKey: order ? order.productKey : '',
      },
    };
  }

  return { code: 400, message: 'unknown action' };
};

// deliver 导出仅供 payNotify 复制使用说明：两个函数目录各自独立，逻辑保持一致
module.exports.deliver = deliver;
