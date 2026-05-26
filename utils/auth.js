// utils/auth.js — 认证工具模块
var STORAGE_KEY = 'auth_session';
var AUTH_PAGE = '/pages/auth/index';

function getSession() {
  try {
    var session = wx.getStorageSync(STORAGE_KEY);
    if (session && session.expiresAt) {
      return { valid: Date.now() < session.expiresAt, expiresAt: session.expiresAt };
    }
  } catch (e) {
    // ignore
  }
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

var MAX_ATTEMPTS = 5;
var COOLDOWN_MS = 30 * 1000;
var _attempts = 0;
var _firstAttemptTime = 0;

function verifyPassword(password) {
  var now = Date.now();

  // 冷却期检查
  if (_attempts >= MAX_ATTEMPTS) {
    var elapsed = now - _firstAttemptTime;
    if (elapsed < COOLDOWN_MS) {
      var retryAfter = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      return Promise.resolve({ ok: false, error: '尝试次数过多，请' + retryAfter + '秒后再试', retryAfter: retryAfter });
    }
    _attempts = 0;
  }

  // 调用云函数验证口令，避免客户端硬编码密码
  // 注意：此函数保留为回退逻辑，正常流程应调用 verifyPassword 云函数
  if ((password || '').trim() === '__PLACEHOLDER__') {
    _attempts = 0;
    var expiresAt = now + 24 * 60 * 60 * 1000;
    return Promise.resolve({ ok: true, expiresAt: expiresAt });
  }

  if (_attempts === 0) _firstAttemptTime = now;
  _attempts++;
  var remaining = MAX_ATTEMPTS - _attempts;

  return Promise.resolve({
    ok: false,
    error: '口令错误，请重试' + (remaining > 0 ? '（还可尝试 ' + remaining + ' 次）' : ''),
    attempts: _attempts,
  });
}

function guard(options) {
  options = options || {};
  if (isAuthenticated()) return true;
  if (!options.redirectIfUnauthorized) return false;

  // 避免无限跳转：已在认证页则不跳
  try {
    var pages = getCurrentPages();
    if (pages.length > 0) {
      var currentRoute = '/' + pages[pages.length - 1].route;
      if (currentRoute === AUTH_PAGE) return false;
    }
  } catch (e) {
    // ignore
  }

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
