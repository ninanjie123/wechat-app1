// pages/auth/index.js — 口令验证页
var auth = require('../../utils/auth');

Page({
  data: {
    password: '',
    loading: false,
    errorMsg: '',
    cooldown: 0,
    shakeError: false,
  },

  _cooldownTimer: null,

  onLoad: function () {
    if (auth.isAuthenticated()) {
      wx.reLaunch({ url: '/pages/index/index' });
    }
  },

  onUnload: function () {
    if (this._cooldownTimer) {
      clearInterval(this._cooldownTimer);
      this._cooldownTimer = null;
    }
  },

  onInput: function (e) {
    this.setData({ password: e.detail.value, errorMsg: '' });
  },

  onSubmit: function () {
    var that = this;
    var password = that.data.password.trim();

    if (!password) {
      that.setData({ errorMsg: '请输入口令', shakeError: true });
      that._clearShake();
      return;
    }

    if (that.data.loading || that.data.cooldown > 0) return;

    that.setData({ loading: true, errorMsg: '' });

    auth.verifyPassword(password).then(function (result) {
      if (result.ok) {
        auth.saveSession(result.expiresAt);
        wx.reLaunch({ url: '/pages/index/index' });
      } else {
        that.setData({
          loading: false,
          errorMsg: result.error,
          shakeError: true,
          password: '',
        });
        that._clearShake();

        if (result.retryAfter) {
          that._startCooldown(result.retryAfter);
        }
      }
    });
  },

  _clearShake: function () {
    var that = this;
    setTimeout(function () {
      that.setData({ shakeError: false });
    }, 600);
  },

  _startCooldown: function (seconds) {
    var that = this;
    that.setData({ cooldown: seconds });
    if (that._cooldownTimer) clearInterval(that._cooldownTimer);
    that._cooldownTimer = setInterval(function () {
      var c = that.data.cooldown - 1;
      if (c <= 0) {
        clearInterval(that._cooldownTimer);
        that._cooldownTimer = null;
        that.setData({ cooldown: 0, errorMsg: '' });
      } else {
        that.setData({ cooldown: c });
      }
    }, 1000);
  },
});
