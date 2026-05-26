// app.js
var auth = require('./utils/auth');

App({
  onLaunch() {
    // 展示本地存储能力
    const logs = wx.getStorageSync('logs') || []
    logs.unshift(Date.now())
    wx.setStorageSync('logs', logs)

    // 获取系统信息 — cu-custom 组件依赖
    const windowInfo = wx.getWindowInfo();
    const deviceInfo = wx.getDeviceInfo();
    const appBaseInfo = wx.getAppBaseInfo();
    this.globalData.StatusBar = windowInfo.statusBarHeight
    this.globalData.CustomBar = deviceInfo.platform === 'ios' ? 76 : 80
    this.globalData.Custom = appBaseInfo.SDKVersion

    // 云开发初始化（模拟器也需调用 init，否则框架会自动尝试并弹错误弹窗）
    if (wx.cloud) {
      try {
        wx.cloud.init({ env: 'cloud1-d8gew60at4e4963ee', traceUser: true });
        this.globalData.cloudReady = true;
      } catch (e) {
        console.warn('云开发初始化失败:', e);
      }
    }

    // 身份验证检查
    this._performAuthCheck();
  },

  onShow: function() {
    if (this.globalData._authCheckComplete) {
      auth.guard({ redirectIfUnauthorized: true });
    }
  },

  _performAuthCheck: function() {
    var app = this;
    setTimeout(function() {
      auth.guard({ redirectIfUnauthorized: true });
      app.globalData._authCheckComplete = true;
    }, 100);
  },

  globalData: {
    userInfo: null,
    StatusBar: 0,
    CustomBar: 0,
    Custom: null,
    cloudReady: false,
    _authCheckComplete: false,
  }
})
