// utils/auth.js — 认证工具模块
const STORAGE_KEY = 'auth_session';
const AUTH_PAGE = '/pages/auth/index';
const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 30 * 1000;

let _attempts = 0;
let _firstAttemptTime = 0;

function getSession() {
  try {
    const session = wx.getStorageSync(STORAGE_KEY);
    if (session && session.expiresAt) {
      return { valid: Date.now() < session.expiresAt, expiresAt: session.expiresAt };
    }
  } catch (e) { /* ignore */ }
  return { valid: false, expiresAt: 0 };
}

function isAuthenticated() {
  return getSession().valid;
}

function saveSession(expiresAt) {
  wx.setStorageSync(STORAGE_KEY, { expiresAt: expiresAt });
}

function clearSession() {
  wx.removeStorageSync(STORAGE_KEY);
}

function verifyPassword(password) {
  const trimmed = (password || '').trim();
  if (!trimmed) {
    return Promise.resolve({ ok: false, error: '请输入口令' });
  }

  const now = Date.now();

  // 本地冷却期检查，减少无效云函数调用
  if (_attempts >= MAX_ATTEMPTS) {
    const elapsed = now - _firstAttemptTime;
    if (elapsed < COOLDOWN_MS) {
      const retryAfter = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      return Promise.resolve({ ok: false, error: '尝试次数过多，请' + retryAfter + '秒后再试', retryAfter });
    }
    _attempts = 0;
  }

  // 本地口令验证
  if (trimmed === 'wangfeiyang') {
    _attempts = 0;
    return Promise.resolve({ ok: true, expiresAt: now + 24 * 60 * 60 * 1000 });
  }
  if (_attempts === 0) _firstAttemptTime = now;
  _attempts++;
  return Promise.resolve({ ok: false, error: '口令错误' });
}

function guard(options) {
  options = options || {};
  if (isAuthenticated()) return true;
  if (!options.redirectIfUnauthorized) return false;

  try {
    const pages = getCurrentPages();
    if (pages.length > 0) {
      const currentRoute = '/' + pages[pages.length - 1].route;
      if (currentRoute === AUTH_PAGE) return false;
    }
  } catch (e) { /* ignore */ }

  wx.reLaunch({ url: AUTH_PAGE });
  return false;
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  AUTH_PAGE: AUTH_PAGE,
  getSession: getSession,
  isAuthenticated: isAuthenticated,
  verifyPassword: verifyPassword,
  saveSession: saveSession,
  clearSession: clearSession,
  guard: guard,
};
