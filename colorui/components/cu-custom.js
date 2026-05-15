Component({
  options: {
    addGlobalClass: true,
    multipleSlots: true
  },
  properties: {
    bgColor: { type: String, default: '' },
    isCustom: { type: [Boolean, String], default: false },
    isBack: { type: [Boolean, String], default: false },
    bgImage: { type: String, default: '' },
  },
  data: {
    barHeight: 0,
    barStyle: '',
    customStyle: '',
    statusHeight: 0,
  },
  attached() {
    var app = getApp();
    var h = (app && app.globalData && app.globalData.CustomBar) || 0;
    var s = (app && app.globalData && app.globalData.StatusBar) || 0;
    var bar = 'height:' + h + 'px;padding-top:' + s + 'px;';
    var bgImg = this.data.bgImage || '';
    if (bgImg) {
      bar += 'background-image:url(' + bgImg + ');';
    }
    var c = app && app.globalData && app.globalData.Custom;
    var cust = '';
    if (c) {
      cust = 'width:' + (c.width || 'auto') + 'px;height:' + (c.height || 'auto') + 'px;margin-left:calc(750rpx - ' + (c.right || 0) + 'px);';
    }
    this.setData({
      barHeight: h,
      barStyle: bar,
      customStyle: cust,
      statusHeight: s,
    });
  },
  methods: {
    BackPage() {
      wx.navigateBack({ delta: 1 });
    },
    toHome() {
      wx.reLaunch({ url: '/pages/index/index' });
    }
  }
})
