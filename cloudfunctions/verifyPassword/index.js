// cloudfunctions/verifyPassword/index.js — 口令验证云函数
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 30 * 1000;

// 内存中的失败尝试记录（按 OPENID）
const _attempts = {};

exports.main = async (event) => {
  const password = (event.password || '').trim();

  if (!password) {
    return { ok: false, error: '请输入口令' };
  }
  if (password.length > 64) {
    return { ok: false, error: '口令长度无效' };
  }

  const storedPassword = process.env.APP_PASSPHRASE || '';

  let openid = 'unknown';
  try {
    const wxContext = cloud.getWXContext();
    openid = wxContext.OPENID || 'unknown';
  } catch (e) {
    // 获取 OPENID 失败时使用 IP 回退
    openid = event.clientIP || 'unknown';
  }

  const now = Date.now();
  const record = _attempts[openid];

  // 检查是否在冷却期
  if (record && record.count >= MAX_ATTEMPTS) {
    const elapsed = now - record.firstAttemptTime;
    if (elapsed < COOLDOWN_MS) {
      const retryAfter = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      return { ok: false, error: '尝试次数过多，请' + retryAfter + '秒后再试', retryAfter };
    }
    // 冷却期已过，重置
    delete _attempts[openid];
  }

  if (password === storedPassword.trim()) {
    delete _attempts[openid];
    const expiresAt = now + 24 * 60 * 60 * 1000;
    return { ok: true, expiresAt };
  }

  // 记录失败尝试
  if (!_attempts[openid]) {
    _attempts[openid] = { count: 0, firstAttemptTime: now };
  }
  _attempts[openid].count++;
  const remaining = MAX_ATTEMPTS - _attempts[openid].count;

  return {
    ok: false,
    error: '口令错误，请重试' + (remaining > 0 ? '（还可尝试 ' + remaining + ' 次）' : ''),
    attempts: _attempts[openid].count,
  };
};
