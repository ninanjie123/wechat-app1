// pages/orders/detail.js — 待做工单详情页
const { getPendingOrders } = require('../../utils/data');
const { addSpacing } = require('../../utils/heti-spacing');

Page({
  data: {
    loading: true,
    order: null,
    basicFields: [],
    techFields: [],
  },

  onLoad(options) {
    const idx = parseInt(options.index);
    const app = getApp();
    // 优先从列表页缓存的当前视图获取，避免数据变更导致索引进位
    const cached = (app.globalData._currentOrders || []);
    const order = cached[idx] || getPendingOrders()[idx];

    if (!order) {
      wx.showToast({ title: '工单不存在', icon: 'none' });
      return;
    }

    const basicFields = [
      { label: '工单名称', value: addSpacing(order.orderName || '') },
      { label: '类型', value: addSpacing(order.status || order.type || '未分类') },
    ];
    const techFields = [
      { label: '施工进度', value: addSpacing(order.progress || '未填写'), wrap: true },
      { label: '设备类型', value: addSpacing(order.deviceType || '未填写') },
      { label: '数量', value: String(order.installQuantity || order.quantity || 1) + ' 台' },
    ];

    this.setData({ loading: false, order, basicFields, techFields });
    wx.setNavigationBarTitle({ title: order.orderName.slice(0, 20) });
  },
});
