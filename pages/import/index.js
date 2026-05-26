// pages/import/index.js — 数据导入页
const XLSX = require('../../libs/xlsx');
const { resetDataCache, clearCloudCollection, importToCloud } = require('../../utils/data');

// Excel 列名 → 数据字段映射
const PROJECT_FIELD_MAP = {
  '序号': 'seq',
  '需求单号': 'demandNo',
  '客户名称项目名称项目': 'customerProjectName',
  '客户名称/项目名称': 'customerProjectName',
  '客户经理': 'accountManager',
  '用户': 'contactPerson',
  '安装类型': 'installType',
  '设备型号': 'deviceModel',
  '网元号': 'networkElementNo',
  '数量': 'quantity',
  '新工程编号': 'newProjectNo',
  '原工程编号': 'originalProjectNo',
  '状态': 'status',
  '是否采购': 'isPurchased',
  '备注': 'remark',
};

const ORDER_FIELD_MAP = {
  '工单名称': 'orderName',
  '施工进度': 'progress',
  '设备类型': 'deviceType',
  '状态': 'status',
  '类型': 'type',
  '数量': 'quantity',
};

const COST_FIELD_MAP = {
  '名称': 'name',
  '建筑安装工程费': 'constructionCost',
  '折扣率': 'discountRate',
  '折后建安': 'discountedCost',
  '安全生产费': 'safetyProductionFee',
  '合计': 'total',
  '折后合计': 'discountedTotal',
};

const COLLECTION_MAP = {
  projects: 'projects',
  orders: 'orders',
  costs: 'costs',
};

function normalizeRow(row, fieldMap) {
  var result = {};
  var keys = Object.keys(row);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (!key || key === 'null' || key.indexOf('__EMPTY') === 0) continue;
    var mapped = fieldMap[key.trim()] || key.trim();
    result[mapped] = row[key];
  }
  return result;
}

function parseSheetToArray(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  const data = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  return data;
}

function parseProjects(workbook, sheetName) {
  var rows = parseSheetToArray(workbook, sheetName);
  return rows.map(function(r) { return normalizeRow(r, PROJECT_FIELD_MAP); })
    .filter(function(r) { return r.demandNo || r.customerProjectName; });
}

function parseOrders(workbook, sheetName) {
  var rows = parseSheetToArray(workbook, sheetName);
  return rows.map(function(r) { return normalizeRow(r, ORDER_FIELD_MAP); })
    .filter(function(r) { return r.orderName || r.type === '合计'; });
}

function parseCosts(workbook, sheetNames, year) {
  var yr = String(year);
  var sheetName = null;
  for (var i = 0; i < sheetNames.length; i++) {
    if (String(sheetNames[i]).indexOf(yr) !== -1) {
      sheetName = sheetNames[i];
      break;
    }
  }
  if (!sheetName) return [];
  var rows = parseSheetToArray(workbook, sheetName);
  return rows.map(function(r) { return Object.assign({ year: Number(year) }, normalizeRow(r, COST_FIELD_MAP)); })
    .filter(function(r) { return r.name; });
}

Page({
  data: {
    projectCount: 0,
    orderCount: 0,
    costCount: 0,
    projectPreview: [],
    orderPreview: [],
    costPreview: [],
    importing: false,
    importType: '',
  },

  onLoad() {
    this.refreshStatus();
  },

  refreshStatus() {
    var projects = wx.getStorageSync('imported_projects') || [];
    var orders = wx.getStorageSync('imported_orders') || [];
    var costs = wx.getStorageSync('imported_costs') || [];
    this.setData({
      projectCount: projects.length,
      orderCount: orders.length,
      costCount: costs.length,
      projectPreview: projects.slice(0, 3),
      orderPreview: orders.slice(0, 3),
      costPreview: costs.slice(0, 3),
    });
  },

  // ── 导入工程编号 ──
  onImportProjects() {
    var that = this;
    that.chooseAndParse('projects', function(workbook) {
      var allProjects = [];
      var names = workbook.SheetNames;
      for (var i = 0; i < names.length; i++) {
        var name = names[i];
        var rows = parseProjects(workbook, name);
        if (rows.length === 0) continue;
        rows.forEach(function(r) { r.sourceSheet = name; });
        allProjects.push.apply(allProjects, rows);
      }
      return allProjects;
    });
  },

  // ── 导入待做工单 ──
  onImportOrders() {
    var that = this;
    that.chooseAndParse('orders', function(workbook) {
      var sheetName = workbook.SheetNames[0];
      return parseOrders(workbook, sheetName);
    });
  },

  // ── 导入项目清算 ──
  onImportCosts() {
    var that = this;
    that.chooseAndParse('costs', function(workbook) {
      var years = [];
      var names = workbook.SheetNames;
      for (var i = 0; i < names.length; i++) {
        var name = names[i];
        var y = parseInt(name);
        if (y >= 2000 && y <= 2100) years.push(y);
      }
      var allCosts = [];
      for (var j = 0; j < years.length; j++) {
        allCosts.push.apply(allCosts, parseCosts(workbook, workbook.SheetNames, years[j]));
      }
      return allCosts;
    });
  },

  chooseAndParse(type, parseFn) {
    const that = this;
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['xls', 'xlsx'],
      success(res) {
        const filePath = res.tempFiles[0].path;
        that.setData({ importing: true, importType: type });

        try {
          const fs = wx.getFileSystemManager();
          const data = fs.readFileSync(filePath);
          const workbook = XLSX.read(new Uint8Array(data), { type: 'array' });
          const parsed = parseFn(workbook);

          if (parsed.length === 0) {
            wx.showToast({ title: '未解析到数据，请检查文件', icon: 'none' });
            that.setData({ importing: false });
            return;
          }

          // 上传到云数据库 + 本地备份
          that.uploadToCloud(type, parsed);
        } catch (e) {
          console.error('解析失败:', e);
          wx.showToast({ title: '解析失败: ' + (e.message || '').slice(0, 20), icon: 'none' });
          that.setData({ importing: false, importType: '' });
        }
      },
      fail(err) {
        if (err.errMsg.includes('cancel')) return;
        wx.showToast({ title: '选择文件失败', icon: 'none' });
      },
    });
  },

  async uploadToCloud(type, parsed) {
    const that = this;
    const collectionName = COLLECTION_MAP[type];
    const storageKey = 'imported_' + type;

    try {
      wx.showLoading({ title: '上传中...', mask: true });

      // 1. 清除云数据库旧数据
      await clearCloudCollection(collectionName);

      // 2. 写入新数据到云数据库
      await importToCloud(collectionName, parsed);

      // 3. 本地也存一份作为离线备份
      wx.removeStorageSync(storageKey);
      wx.setStorageSync(storageKey, parsed);

      // 4. 记录更新时间（按类型独立存储）
      wx.setStorageSync('last_import_time_' + type, Date.now());

      // 5. 重置内存缓存，下次读取时从云端拉取
      resetDataCache();
      that.refreshStatus();

      wx.hideLoading();
      wx.showToast({ title: '导入成功 ' + parsed.length + ' 条', icon: 'success' });
    } catch (e) {
      wx.hideLoading();
      console.error('云端导入失败:', e);
      // 云端失败时，至少保证本地导入成功
      wx.removeStorageSync(storageKey);
      wx.setStorageSync(storageKey, parsed);
      wx.setStorageSync('last_import_time_' + type, Date.now());
      resetDataCache();
      that.refreshStatus();
      wx.showToast({ title: '已本地导入 ' + parsed.length + ' 条（云端同步失败）', icon: 'none' });
    }
    that.setData({ importing: false, importType: '' });
  },

  // ── 清除 ──
  onClearProjects() {
    this.clearData('projects', '工程编号');
  },

  onClearOrders() {
    this.clearData('orders', '待做工单');
  },

  onClearCosts() {
    this.clearData('costs', '项目清算');
  },

  onClearAll() {
    var that = this;
    wx.showModal({
      title: '清除全部',
      content: '确认清除所有导入数据？同时会清除云端数据。',
      success: function (res) {
        if (res.confirm) {
          wx.showLoading({ title: '清除中...', mask: true });
          Promise.all([
            clearCloudCollection('projects'),
            clearCloudCollection('orders'),
            clearCloudCollection('costs'),
          ]).then(() => {
            wx.removeStorageSync('imported_projects');
            wx.removeStorageSync('imported_orders');
            wx.removeStorageSync('imported_costs');
            wx.removeStorageSync('last_import_time_projects');
            wx.removeStorageSync('last_import_time_orders');
            wx.removeStorageSync('last_import_time_costs');
            resetDataCache();
            that.refreshStatus();
            wx.hideLoading();
            wx.showToast({ title: '已全部清除', icon: 'none' });
          }).catch(() => {
            wx.removeStorageSync('imported_projects');
            wx.removeStorageSync('imported_orders');
            wx.removeStorageSync('imported_costs');
            wx.removeStorageSync('last_import_time_projects');
            wx.removeStorageSync('last_import_time_orders');
            wx.removeStorageSync('last_import_time_costs');
            resetDataCache();
            that.refreshStatus();
            wx.hideLoading();
            wx.showToast({ title: '已本地清除（云端清除失败）', icon: 'none' });
          });
        }
      },
    });
  },

  async clearData(type, label) {
    const that = this;
    const collectionName = COLLECTION_MAP[type];
    const storageKey = 'imported_' + type;

    wx.showLoading({ title: '清除中...', mask: true });
    try {
      await clearCloudCollection(collectionName);
    } catch (e) {
      console.warn('云端清除失败:', e);
    }
    wx.removeStorageSync(storageKey);
    wx.removeStorageSync('last_import_time_' + type);
    resetDataCache();
    that.refreshStatus();
    wx.hideLoading();
    wx.showToast({ title: '已清除' + label + '导入数据', icon: 'none' });
  },
});
