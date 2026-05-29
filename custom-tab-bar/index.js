Component({
  data: {
    selected: 0,
    visible: true,
    list: [
      { pagePath: '/pages/index/index', text: '首页', iconPath: '/images/tabbar/home.png', selectedIconPath: '/images/tabbar/home-selected.png' },
      { pagePath: '/pages/orders/list', text: '待做工单', iconPath: '/images/tabbar/order.png', selectedIconPath: '/images/tabbar/order-selected.png' },
      { pagePath: '/pages/projects/list', text: '工程编号', iconPath: '/images/tabbar/project.png', selectedIconPath: '/images/tabbar/project-selected.png' },
      { pagePath: '/pages/cost/index', text: '项目清算', iconPath: '/images/tabbar/cost.png', selectedIconPath: '/images/tabbar/cost-selected.png' },
    ],
  },

  lifetimes: {
    attached() {
      // 使用 nextTick 延迟同步，避免 reLaunch 后 getCurrentPages() 返回旧页面栈
      var that = this;
      wx.nextTick(function() {
        that.syncVisible();
      });
    },
  },

  pageLifetimes: {
    show() {
      this.syncVisible();
    },
  },

  methods: {
    syncVisible() {
      var pages = getCurrentPages();
      // 页面栈为空时延迟重试（reLaunch 后过渡期）
      if (!pages.length) {
        var that = this;
        wx.nextTick(function() {
          that.syncVisible();
        });
        return;
      }
      var route = '/' + pages[pages.length - 1].route;
      // 认证页不显示 tab bar
      if (route === '/pages/auth/index') {
        this.setData({ visible: false });
        return;
      }
      var tabPaths = this.data.list.map(function(item) { return item.pagePath; });
      var isTab = tabPaths.indexOf(route) !== -1;
      if (isTab) {
        var idx = tabPaths.indexOf(route);
        this.setData({ visible: true, selected: idx });
      } else if (pages.length >= 2) {
        // 非 tab 页（如详情页）：仅当确实从 tab 页导航进来时才隐藏
        var prevRoute = '/' + pages[pages.length - 2].route;
        if (tabPaths.indexOf(prevRoute) !== -1) {
          this.setData({ visible: false });
        }
      }
    },

    switchTab(e) {
      var index = e.currentTarget.dataset.index;
      var path = e.currentTarget.dataset.path;
      if (this.data.selected === index) return;
      wx.switchTab({ url: path });
    },
  },
});
