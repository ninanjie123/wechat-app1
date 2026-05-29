// pages/orders/list.js — 待做工单列表页
const data = require('../../utils/data');
const heti = require('../../utils/heti-spacing');
const { debounce } = require('../../utils/debounce');

const typeClassMap = {
  '未能安装': 'tag-red',
  '未安排施工': 'tag-orange',
  '计划施工': 'tag-blue',
  '正在施工': 'tag-green',
  '未完成': 'tag-gray',
  '合计': 'tag-purple',
};

const tagColorMap = {
  'tag-red':    { tagColor: '#dc2626', tagColorName: 'red' },
  'tag-orange': { tagColor: '#d97706', tagColorName: 'orange' },
  'tag-blue':   { tagColor: '#2563eb', tagColorName: 'blue' },
  'tag-green':  { tagColor: '#059669', tagColorName: 'green' },
  'tag-gray':   { tagColor: '#64748b', tagColorName: 'grey' },
  'tag-purple': { tagColor: '#7c3aed', tagColorName: 'purple' },
};

// 为每条工单附加展示所需字段（标签类、标签色、Heti 间距）
function enrichOrder(o) {
  var tagClass = typeClassMap[o.status || o.type] || 'tag-blue';
  var colorInfo = tagColorMap[tagClass] || { tagColor: '#2563eb', tagColorName: 'blue' };
  var spaced = heti.spacingFields(o, ['orderName', 'deviceType', 'progress', 'status']);
  return Object.assign({}, spaced, {
    tagClass: tagClass,
    tagColor: colorInfo.tagColor,
    tagColorName: colorInfo.tagColorName,
  });
}

Page({
  _hasLoaded: false,

  data: {
    loading: true,
    orders: [],
    keyword: '',
    filterType: '',
    filterDeviceType: '',
    typeOptions: [],
    deviceTypeOptions: [],
    showFilter: false,
  },

  loadOrders: function() {
    var that = this;
    var allOrders = wx.getStorageSync('imported_orders');

    if (!allOrders || !allOrders.length) {
      // 未导入：无数据
      data.loadCore().then(function() {
        var opts = data.getFilterOptions();
        var orders = data.searchOrders({}).filter(function(o) {
          return o.orderName || o.type === '合计';
        }).map(function(o) { return enrichOrder(o); });
        that.setData({
          orders: orders,
          typeOptions: opts.orderTypes,
          deviceTypeOptions: opts.orderDeviceTypes,
          loading: false,
        }, function() { setTimeout(function() { wx.stopPullDownRefresh(); }, 600); });
      }).catch(function(err) {
        console.error('数据加载失败:', err);
        wx.showToast({ title: '数据加载失败', icon: 'none' });
        that.setData({ loading: false }, function() { setTimeout(function() { wx.stopPullDownRefresh(); }, 600); });
      });
      return;
    }

    // 已导入数据：提取筛选选项
    var typeSet = {};
    var deviceSet = {};
    for (var m = 0; m < allOrders.length; m++) {
      var o = allOrders[m];
      var label = o.status || o.type;
      if (label) typeSet[label] = true;
      if (o.deviceType) deviceSet[o.deviceType] = true;
    }

    var orders = allOrders.filter(function(o) {
      return o.orderName || o.type === '合计';
    }).map(function(o) { return enrichOrder(o); });

    that.setData({
      orders: orders,
      typeOptions: Object.keys(typeSet),
      deviceTypeOptions: Object.keys(deviceSet),
      loading: false,
    }, function() { setTimeout(function() { wx.stopPullDownRefresh(); }, 600); });
  },

    onPullDownRefresh: function() {
    this.loadOrders();
  },

  onLoad: function() {
    var that = this;
    that._hasLoaded = true;
    that._debouncedSearch = debounce(function() { that.doSearch(); }, 300);
    that.loadOrders();
  },

  onShow: function() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1, visible: true });
    }
    if (this._hasLoaded) {
      // 轻量刷新：检查导入数据是否有变化
      var imported = wx.getStorageSync('imported_orders');
      if (imported && imported.length > 0 && imported.length !== this.data.orders.length) {
        this.loadOrders();
      }
      return;
    }
    this._hasLoaded = true;
    this.loadOrders();
  },

  doSearch: function() {
    var that = this;
    var keyword = this.data.keyword;
    var filterType = this.data.filterType;
    var filterDeviceType = this.data.filterDeviceType;
    // 优先从 Storage 读取导入数据
    var allOrders = wx.getStorageSync('imported_orders');
    if (!allOrders || !allOrders.length) {
      allOrders = data.searchOrders({});
    }
    // 过滤
    if (keyword) {
      var kw = keyword.toLowerCase();
      allOrders = allOrders.filter(function(o) {
        return (String(o.orderName || '').toLowerCase().indexOf(kw) !== -1) ||
          (String(o.progress || '').toLowerCase().indexOf(kw) !== -1) ||
          (String(o.deviceType || '').toLowerCase().indexOf(kw) !== -1);
      });
    }
    if (filterType) {
      allOrders = allOrders.filter(function(o) { return (o.status || o.type) === filterType; });
    }
    if (filterDeviceType) {
      allOrders = allOrders.filter(function(o) { return o.deviceType === filterDeviceType; });
    }
    var orders = allOrders.filter(function(o) {
      return o.orderName || o.type === '合计';
    }).map(function(o) { return enrichOrder(o); });
    this.setData({ orders: orders });
  },

  onSearchInput: function(e) {
    this.setData({ keyword: e.detail.value });
    this._debouncedSearch();
  },

  onClearKeyword: function() {
    this.setData({ keyword: '' });
    this.doSearch();
  },

  onToggleFilter: function() {
    this.setData({ showFilter: !this.data.showFilter });
  },

  onFilterType: function(e) {
    var type = e.currentTarget.dataset.type;
    this.setData({ filterType: type === this.data.filterType ? '' : type });
    this.doSearch();
  },

  onFilterDeviceType: function(e) {
    var dt = e.currentTarget.dataset.deviceType;
    this.setData({ filterDeviceType: dt === this.data.filterDeviceType ? '' : dt });
    this.doSearch();
  },

  onTapOrder: function(e) {
    var idx = e.currentTarget.dataset.index;
    var app = getApp();
    app.globalData._currentOrders = this.data.orders;
    wx.navigateTo({
      url: '/pages/orders/detail?index=' + idx,
    });
  },
});
