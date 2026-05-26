// pages/index/index.js — 首页 Dashboard
var data = require('../../utils/data');

var PIE_COLORS = [
  '#f2a5b5', '#b8d9e6', '#c1e1c1', '#f7dcb4', '#d4b8d9',
  '#f9c9a8', '#a8d8c8', '#e8c4d0', '#b5c9e8', '#f5d5c6',
];

// 活跃状态：需要关注
var ACTIVE_STATUSES = ['计划施工', '正在施工'];

// 工单类型 chip 配色：不同状态使用不同颜色区分
var CHIP_COLORS = {
  '未能安装':   { bg: '#fee2e2', text: '#dc2626' },
  '未安排施工': { bg: '#fef3c7', text: '#b45309' },
  '计划施工':   { bg: '#dbeafe', text: '#2563eb' },
  '正在施工':   { bg: '#d1fae5', text: '#047857' },
  '未完成':     { bg: '#f1f5f9', text: '#64748b' },
  '未知':       { bg: '#ede9fe', text: '#7c3aed' },
};
var CHIP_DEFAULT_COLOR = { bg: '#ccfbf1', text: '#0f766e' };

Page({
  data: {
    loading: true,
    orderStats: { total: 0, totalQuantity: 0, typeStats: {} },
    projectStats: { total: 0, statusStats: {}, sheetCount: 0 },
    statusStatsArray: [],
    // 新增：首页有意义的数据
    activeOrderCount: 0,      // 活跃工单数（计划施工+正在施工）
    completionRate: 0,        // 工程完工率
    recentOrders: [],         // 最近 3 条活跃工单
    hasCharts: false,
    chartLegend: [],
    chartVisible: true,       // 控制 canvas native 组件显隐，避免导航时悬浮
    cardEnter: true,          // 卡片入场动画开关
    updateTimes: [],          // 三类数据的更新时间 [{label, timeStr}]
  },

  calcOrderStats: function(orders) {
    var typeStats = {};
    var totalOrders = 0;
    var totalQuantity = 0;
    var activeOrders = 0;
    var summaryQty = 0;

    for (var i = 0; i < orders.length; i++) {
      if (orders[i].type === '合计') {
        summaryQty = Number(orders[i].quantity) || 0;
        break;
      }
    }

    for (var j = 0; j < orders.length; j++) {
      var o = orders[j];
      if (!o.orderName && o.type !== '合计') continue;
      var t = o.status || o.type || '未知';
      typeStats[t] = (typeStats[t] || 0) + 1;
      totalOrders++;
      var qty = Number(o.quantity);
      if (!qty || qty <= 0) qty = 1;
      totalQuantity += qty;
      // 统计活跃工单
      if (ACTIVE_STATUSES.indexOf(t) !== -1) activeOrders++;
    }

    if (summaryQty > 0) {
      totalOrders = summaryQty;
      totalQuantity = summaryQty;
    }

    // 生成带颜色的 chip 列表
    var chipList = [];
    var keys = Object.keys(typeStats);
    for (var k = 0; k < keys.length; k++) {
      var type = keys[k];
      var c = CHIP_COLORS[type] || CHIP_DEFAULT_COLOR;
      chipList.push({ type: type, count: typeStats[type], bg: c.bg, color: c.text });
    }

    return { total: totalOrders, totalQuantity: totalQuantity, typeStats: typeStats, activeCount: activeOrders, chipList: chipList };
  },

  // 提取最近活跃工单（最多 3 条）
  extractRecentOrders: function(orders) {
    var active = [];
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      if (!o.orderName || !o.progress) continue;
      var t = o.status || o.type || '';
      if (ACTIVE_STATUSES.indexOf(t) !== -1) {
        active.push({
          name: o.orderName.length > 28 ? o.orderName.slice(0, 28) + '…' : o.orderName,
          progress: o.progress.length > 32 ? o.progress.slice(0, 32) + '…' : o.progress,
          deviceType: o.deviceType || '',
          status: t,
          quantity: o.quantity,
        });
        if (active.length >= 3) break;
      }
    }
    return active;
  },

  refreshStats: function() {
    var that = this;
    var storedOrders = wx.getStorageSync('imported_orders');

    var finishStats = function(projectStats, orderStats, recentOrders) {
      var completed = (projectStats.statusStats || {})['完成'] || 0;
      var rate = projectStats.total > 0 ? Math.round(completed / projectStats.total * 100) : 0;
      // 将 statusStats 对象转为数组，方便 WXML 遍历获取数字索引
      var ss = projectStats.statusStats || {};
      var statusStatsArray = Object.keys(ss).map(function(k, i) {
        return { status: k, count: ss[k], idx: i };
      });
      that.formatImportTime();
      that.setData({
        orderStats: orderStats,
        projectStats: projectStats,
        statusStatsArray: statusStatsArray,
        activeOrderCount: orderStats.activeCount,
        completionRate: rate,
        recentOrders: recentOrders,
        loading: false,
      }, function() { that.drawChart(); });
    };

    if (storedOrders && storedOrders.length) {
      var orderStats = that.calcOrderStats(storedOrders);
      var recentOrders = that.extractRecentOrders(storedOrders);
      data.loadCore().then(function() {
        if (!that._pageVisible) return;
        finishStats(data.getProjectStats(), orderStats, recentOrders);
      }).catch(function(err) {
        console.error('数据加载失败:', err);
        wx.showToast({ title: '数据加载失败', icon: 'none' });
        if (that._pageVisible) that.setData({ loading: false });
      });
    } else {
      data.loadCore().then(function() {
        if (!that._pageVisible) return;
        var allOrders = data.getPendingOrders();
        var orderStats = that.calcOrderStats(allOrders);
        var recentOrders = that.extractRecentOrders(allOrders);
        finishStats(data.getProjectStats(), orderStats, recentOrders);
      }).catch(function(err) {
        console.error('数据加载失败:', err);
        wx.showToast({ title: '数据加载失败', icon: 'none' });
        if (that._pageVisible) that.setData({ loading: false });
      });
    }
  },

  drawChart: function() {
    var that = this;
    var os = that.data.orderStats;
    var typeStats = os.typeStats;
    var keys = Object.keys(typeStats || {});
    if (keys.length === 0) {
      that.setData({ hasCharts: false, chartLegend: [] });
      return;
    }

    var items = [];
    var total = 0;
    keys.forEach(function(k) {
      var v = typeStats[k] || 0;
      total += v;
      items.push({ name: k, value: v });
    });
    items.sort(function(a, b) { return b.value - a.value; });

    var legend = items.map(function(item, i) {
      return {
        name: item.name,
        value: item.value,
        color: PIE_COLORS[i % PIE_COLORS.length],
      };
    });

    that.setData({ hasCharts: true, chartLegend: legend }, function() {
      that._total = total;
      that._items = items;
      that._drawCanvas();
    });
  },

  _drawCanvas: function(highlightIdx) {
    var that = this;
    // 页面已隐藏则不绘制，防止导航切换时 canvas 错位悬浮
    if (!that._pageVisible) return;
    // 延迟一帧确保 canvas 节点在 setData 重绘后已就位
    wx.nextTick(function() {
      var query = wx.createSelectorQuery().in(that);
      query.select('#chart-canvas').fields({ node: true, size: true }).exec(function(res) {
        if (!res || !res[0] || !res[0].node) return;
      var canvas = res[0].node;
      var dpr = wx.getSystemInfoSync().pixelRatio;
      var w = res[0].width;
      var h = res[0].height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      var ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      var cx = w / 2;
      var cy = h * 0.42;
      var outerR = Math.min(cx, cy) * 0.82;
      var innerR = outerR * 0.48;
      var items = that._items;
      var total = that._total;
      var gap = 0.03;
      var colors = PIE_COLORS;

      var startAngle = -Math.PI / 2;
      for (var i = 0; i < items.length; i++) {
        var ratio = items[i].value / total;
        var sweep = ratio * Math.PI * 2;
        var endAngle = startAngle + sweep;
        var isHL = (typeof highlightIdx === 'number' && i === highlightIdx);

        ctx.save();
        if (isHL) {
          ctx.shadowColor = 'rgba(0,0,0,0.25)';
          ctx.shadowBlur = 14;
          ctx.translate(cx, cy);
          ctx.scale(1.06, 1.06);
          ctx.translate(-cx, -cy);
        }

        ctx.beginPath();
        ctx.arc(cx, cy, outerR, startAngle + gap, endAngle - gap);
        ctx.arc(cx, cy, innerR, endAngle - gap, startAngle + gap, true);
        ctx.closePath();
        ctx.fillStyle = colors[i % colors.length];
        ctx.fill();

        ctx.restore();

        if (ratio > 0.05) {
          var midAngle = startAngle + sweep / 2;
          var labelR = (outerR + innerR) / 2;
          var lx = cx + Math.cos(midAngle) * labelR;
          var ly = cy + Math.sin(midAngle) * labelR;
          ctx.fillStyle = '#4a4a4a';
          ctx.font = 'bold ' + (ratio > 0.12 ? 13 : 11) + 'px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(Math.round(ratio * 100) + '%', lx, ly);
        }

        startAngle = endAngle;
      }

      ctx.fillStyle = '#333';
      if (typeof highlightIdx === 'number') {
        var hi = items[highlightIdx];
        var hPct = Math.round(hi.value / total * 100);
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hi.name, cx, cy - 9);
        ctx.fillText(hi.value + ' 台 · ' + hPct + '%', cx, cy + 9);
      } else {
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('共 ' + total + ' 台', cx, cy);
      }

      that._canvasRects = { cx: cx, cy: cy, outerR: outerR, innerR: innerR };
      });
    });
  },

  onChartTouch: function(e) {
    var that = this;
    var touch = e.touches[0];
    var rect = this._canvasRects;
    if (!rect) return;

    var dx = touch.x - rect.cx;
    var dy = touch.y - rect.cy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < rect.innerR || dist > rect.outerR) {
      if (that._highlightIdx !== undefined) {
        that._highlightIdx = undefined;
        that._drawCanvas();
      }
      return;
    }

    var angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;

    var items = that._items;
    var total = that._total;
    var accum = 0;
    for (var i = 0; i < items.length; i++) {
      accum += (items[i].value / total) * Math.PI * 2;
      if (angle <= accum) {
        if (that._highlightIdx === i) {
          that._highlightIdx = undefined;
          that._drawCanvas();
        } else {
          that._highlightIdx = i;
          that._drawCanvas(i);
        }
        return;
      }
    }
  },

  _hasLoaded: false,
  _pageVisible: false,

  formatImportTime: function() {
    var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
    var formatTs = function(ts) {
      var d = new Date(ts);
      return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    };
    var types = [
      { key: 'projects', label: '工程编号' },
      { key: 'orders',   label: '待做工单' },
      { key: 'costs',    label: '项目清算' },
    ];
    var updateTimes = [];
    for (var i = 0; i < types.length; i++) {
      var ts = wx.getStorageSync('last_import_time_' + types[i].key);
      updateTimes.push({
        label: types[i].label,
        timeStr: ts ? formatTs(ts) : '暂无数据',
        imported: !!ts,
      });
    }
    this.setData({ updateTimes: updateTimes });
  },

  onLoad: function() {
    this._hasLoaded = true;
    this._pageVisible = true;
    this.refreshStats();
  },

  onShow: function() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0, visible: true });
    }
    this._pageVisible = true;
    this.setData({ chartVisible: true });
    this.formatImportTime();

    // 每次切回首页重新触发卡片入场动画
    var that = this;
    that.setData({ cardEnter: false });
    setTimeout(function() {
      if (that._pageVisible) that.setData({ cardEnter: true });
    }, 50);

    if (this._hasLoaded) {
      var importedOrders = wx.getStorageSync('imported_orders') || [];
      var importedProjects = wx.getStorageSync('imported_projects') || [];
      // 检测导入数据是否变化（条数不同或数据被清除），有变化则全量刷新
      var ordNew = importedOrders.length;
      var prjNew = importedProjects.length;
      var ordOld = this._lastOrderCount || 0;
      var prjOld = this._lastProjectCount || 0;
      if (ordNew !== ordOld || prjNew !== prjOld) {
        this._lastOrderCount = ordNew;
        this._lastProjectCount = prjNew;
        this.refreshStats();
        return;
      }
      if (ordNew) {
        this.data.orderStats = this.calcOrderStats(importedOrders);
      }
      this.drawChart();
      return;
    }
    this._hasLoaded = true;
    this.refreshStats();
  },

  onHide: function() {
    this._pageVisible = false;
  },

  goToOrders: function() {
    wx.switchTab({ url: '/pages/orders/list' });
  },
  goToProjects: function() {
    wx.switchTab({ url: '/pages/projects/list' });
  },
  goToCost: function() {
    wx.switchTab({ url: '/pages/cost/index' });
  },
  onAIOpen: function() {
    this.setData({ chartVisible: false });
  },

  onAIClose: function() {
    this.setData({ chartVisible: true }, function() {
      this.drawChart();
    }.bind(this));
  },

  goToAI: function() {
    wx.navigateTo({ url: '/pages/ai/index' });
  },
  goToImport: function() {
    wx.navigateTo({ url: '/pages/import/index' });
  },
});
