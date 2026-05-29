// pages/import/index.js — 数据导入页
const XLSX = require('../../libs/xlsx');
const { resetDataCache, clearCloudCollection, importToCloud } = require('../../utils/data');

var STORAGE_KEYS = [
  'imported_projects', 'imported_orders', 'imported_costs',
  'last_import_time_projects', 'last_import_time_orders', 'last_import_time_costs',
];

function localClear() {
  for (var i = 0; i < STORAGE_KEYS.length; i++) {
    wx.removeStorageSync(STORAGE_KEYS[i]);
  }
  resetDataCache();
}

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

// Excel 列名 → 数据字段映射（支持精确匹配 + 模糊包含匹配）
const ORDER_FIELD_ALIASES = [
  { field: 'orderName',  aliases: ['工单名称', '名称', '站点名称', '站点', '客户名称'] },
  { field: 'progress',   aliases: ['施工进度', '进度', '当前进度', '安装进度'] },
  { field: 'deviceType', aliases: ['设备类型', '型号', '设备型号', '终端类型', 'CPE型号'] },
  { field: 'status',     aliases: ['状态', '当前状态', '安装状态', '施工状态'] },
  { field: 'type',       aliases: ['类型', '工单类型', '分类'] },
  { field: 'quantity',   aliases: ['数量', '总数', '总计'] },
  { field: 'installQuantity', aliases: ['安装数量', '安装台数', '实际数量', '实装数量'] },
];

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

function matchColumn(columnName, fieldMap) {
  var trimmed = String(columnName || '').trim();
  if (!trimmed) return null;
  return fieldMap[trimmed] || null;
}

// 模糊列名匹配：遍历别名列表，取最长命中（避免"安装数量"被"数量"误匹配）
function fuzzyMatchColumn(columnName, aliasList) {
  var trimmed = String(columnName || '').trim().toLowerCase();
  if (!trimmed) return null;
  var bestField = null;
  var bestLen = 0;
  for (var i = 0; i < aliasList.length; i++) {
    var entry = aliasList[i];
    for (var j = 0; j < entry.aliases.length; j++) {
      var alias = entry.aliases[j].toLowerCase();
      if (trimmed.indexOf(alias) !== -1 && alias.length > bestLen) {
        bestField = entry.field;
        bestLen = alias.length;
      }
    }
  }
  return bestField;
}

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

// 使用别名列表的模糊匹配版 normalizeRow
function fuzzyNormalizeRow(row, aliasList) {
  var result = {};
  var keys = Object.keys(row);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (!key || key === 'null' || key.indexOf('__EMPTY') === 0) continue;
    var mapped = fuzzyMatchColumn(key, aliasList) || key.trim();
    // 防止同名字段被多次覆盖（多个别名命中同一 field 时，保留首次值）
    if (result[mapped] === undefined) {
      result[mapped] = row[key];
    }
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
  return rows.map(function(r) { return fuzzyNormalizeRow(r, ORDER_FIELD_ALIASES); })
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
    if (this.data.importing) return;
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
    if (this.data.importing) return;
    var that = this;
    that.chooseAndParse('orders', function(workbook) {
      var sheetName = workbook.SheetNames[0];
      return parseOrders(workbook, sheetName);
    });
  },

  // ── 导入项目清算 ──
  onImportCosts() {
    if (this.data.importing) return;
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
          ]).then(function() {
            localClear();
            that.refreshStatus();
            wx.hideLoading();
            wx.showToast({ title: '已全部清除', icon: 'none' });
          }).catch(function() {
            localClear();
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
