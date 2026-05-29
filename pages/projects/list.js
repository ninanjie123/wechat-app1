// pages/projects/list.js — 工程编号查询页
const data = require('../../utils/data');
const heti = require('../../utils/heti-spacing');
const { debounce } = require('../../utils/debounce');

const INSTALL_GROUPS = ['新建', '扩容', '上联/优化', '其他'];
const DEVICE_GROUPS = ['1800Ⅰ', '1800Ⅱ', '1800Ⅴ', '其他'];
const BOARD_TYPES = ['EMS10', 'EG10', 'EX4', 'SLNO', 'EC1', 'TTA'];
const BOARD_GROUPS = ['EMS10', 'EG10', 'EX4', 'SLNO', '其他板卡', '无板卡'];

function groupInstallType(raw) {
  if (!raw) return '其他';
  if (raw === '新建') return '新建';
  if (raw === '扩容') return '扩容';
  if (raw.indexOf('上联') !== -1 || raw.indexOf('优化') !== -1) return '上联/优化';
  return '其他';
}

function groupDeviceModel(raw) {
  if (raw == null || raw === '') return '其他';
  var m = String(raw).trim();
  if (/^1800I[^IV]/.test(m) || m === '1800I') return '1800Ⅰ';
  if (m.indexOf('1800II') === 0) return '1800Ⅱ';
  if (m.indexOf('1800V') !== -1 || m.indexOf('1800Ⅴ') !== -1) return '1800Ⅴ';
  return '其他';
}

function extractBoardType(raw) {
  if (raw == null || raw === '') return '';
  var m = String(raw).trim().toUpperCase();
  for (var i = 0; i < BOARD_TYPES.length; i++) {
    if (m.indexOf(BOARD_TYPES[i]) !== -1) return BOARD_TYPES[i];
  }
  return '';
}

function mapStatusClass(status) {
  if (!status) return 's-blue';
  if (status.indexOf('完成') !== -1) return 's-green';
  if (status.indexOf('取消') !== -1 || status.indexOf('借货') !== -1) return 's-orange';
  if (status.indexOf('无法安装') !== -1) return 's-red';
  return 's-blue';
}

function withStatusClass(list) {
  return list.map(function(p) {
    var spaced = heti.spacingFields(p, ['customerProjectName', 'demandNo', 'installType', 'deviceModel', 'networkElementNo', 'newProjectNo', 'isPurchased']);
    return Object.assign({}, spaced, { statusClass: mapStatusClass(p.status) });
  });
}

function expandInstallType(group) {
  var all = data.getFilterOptions().installTypes;
  return all.filter(function(raw) { return groupInstallType(raw) === group; });
}

function expandDeviceModel(group) {
  var all = data.getFilterOptions().deviceModels;
  return all.filter(function(raw) { return groupDeviceModel(raw) === group; });
}

function expandBoardType(group) {
  if (group === '无板卡') return [''];
  var all = data.getFilterOptions().deviceModels;
  if (group === '其他板卡') {
    return all.filter(function(raw) {
      var bt = extractBoardType(raw);
      return bt && BOARD_GROUPS.slice(0, 4).indexOf(bt) === -1;
    });
  }
  return all.filter(function(raw) { return extractBoardType(raw) === group; });
}

Page({
  data: {
    loading: true,
    projects: [],
    keyword: '',
    filterInstallType: '',
    filterDeviceModel: '',
    filterBoardType: '',
    filterProjectNo: '',
    installTypes: INSTALL_GROUPS,
    deviceModels: DEVICE_GROUPS,
    boardTypes: BOARD_GROUPS,
    projectNos: [],
    showFilter: false,
  },

  _hasLoaded: false,

  loadProjects: function() {
    var that = this;
    data.loadData().then(function() {
      var opts = data.getFilterOptions();
      that.setData({
        projects: withStatusClass(data.searchProjects({})),
        projectNos: opts.projectNos.sort(),
        loading: false,
      }, function() { setTimeout(function() { wx.stopPullDownRefresh(); }, 600); });
    }).catch(function(err) {
      console.error('数据加载失败:', err);
      that.setData({ loading: false }, function() { setTimeout(function() { wx.stopPullDownRefresh(); }, 600); });
    });
  },

  onPullDownRefresh: function() {
    this.loadProjects();
  },

  onLoad: function() {
    var that = this;
    that._hasLoaded = true;
    that._debouncedSearch = debounce(function() { that.doSearch(); }, 300);
    that.loadProjects();
  },

  onShow: function() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2, visible: true });
    }
    if (this._hasLoaded) {
      var imported = wx.getStorageSync('imported_projects');
      if (imported && imported.length > 0 && imported.length !== this.data.projects.length) {
        this.loadProjects();
      }
      return;
    }
    this._hasLoaded = true;
    this.loadProjects();
  },

  onSearchInput: function(e) {
    this.setData({ keyword: e.detail.value });
    this._debouncedSearch();
  },

  onClearKeyword: function() {
    this.setData({ keyword: '' });
    this.doSearch();
  },

  doSearch: function() {
    var keyword = this.data.keyword;
    var filterInstallType = this.data.filterInstallType;
    var filterDeviceModel = this.data.filterDeviceModel;
    var filterBoardType = this.data.filterBoardType;
    var filterProjectNo = this.data.filterProjectNo;

    var installTypes = filterInstallType ? expandInstallType(filterInstallType) : [];
    var deviceModels = filterDeviceModel ? expandDeviceModel(filterDeviceModel) : [];
    var boardTypes = filterBoardType ? expandBoardType(filterBoardType) : [];

    var list = data.searchProjects({ keyword: keyword, projectNo: filterProjectNo });

    if (installTypes.length) {
      list = list.filter(function(item) { return installTypes.indexOf(item.installType) !== -1; });
    }
    if (deviceModels.length) {
      list = list.filter(function(item) { return deviceModels.indexOf(item.deviceModel) !== -1; });
    }
    if (boardTypes.length) {
      if (filterBoardType === '无板卡') {
        list = list.filter(function(item) { return !extractBoardType(item.deviceModel); });
      } else {
        list = list.filter(function(item) { return boardTypes.indexOf(extractBoardType(item.deviceModel)) !== -1; });
      }
    }

    this.setData({ projects: withStatusClass(list) });
  },

  onToggleFilter: function() {
    var next = !this.data.showFilter;
    this.setData({ showFilter: next });
  },

  onFilterChange: function(e) {
    var field = e.currentTarget.dataset.field;
    var value = e.currentTarget.dataset.value;
    if (!field) return;
    var current = this.data[field];
    var update = {};
    update[field] = current === value ? '' : value;
    this.setData(update);
    this.doSearch();
  },

  onSelectProjectNo: function(e) {
    var value = e.currentTarget.dataset.value;
    var current = this.data.filterProjectNo;
    this.setData({ filterProjectNo: current === value ? '' : value });
    this.doSearch();
  },

  onTapProject: function(e) {
    var idx = e.currentTarget.dataset.index;
    var app = getApp();
    app.globalData._currentProjects = this.data.projects;
    wx.navigateTo({
      url: '/pages/projects/detail?index=' + idx,
    });
  },
});
