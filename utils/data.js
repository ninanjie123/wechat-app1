// utils/data.js — 数据加载和搜索过滤工具模块
const DATA = {};
let _corePromise = null;
let _projectPromise = null;
let _storagePromise = null;

function yieldToMain(ms) {
  return new Promise(resolve => setTimeout(resolve, ms || 0));
}

// ── 云数据库操作 ──
function isCloudReady() {
  try {
    const app = getApp();
    return app && app.globalData && app.globalData.cloudReady;
  } catch (e) {
    return false;
  }
}

function tryGetLocalLength(key) {
  try {
    const data = wx.getStorageSync(key);
    return data && data.length ? data.length : 0;
  } catch (e) {
    return 0;
  }
}

function getDb() {
  if (!isCloudReady() || !wx.cloud) return null;
  try {
    return wx.cloud.database();
  } catch (e) {
    return null;
  }
}

async function fetchCloudCollection(name) {
  const db = getDb();
  if (!db) return [];
  const MAX = 100;
  let all = [];
  let skip = 0;
  while (true) {
    const res = await db.collection(name).skip(skip).limit(MAX).get();
    if (!res.data || res.data.length === 0) break;
    all = all.concat(res.data);
    if (res.data.length < MAX) break;
    skip += MAX;
  }
  return all;
}

async function clearCloudCollection(name) {
  if (!isCloudReady() || !wx.cloud) return;
  try {
    const res = await wx.cloud.callFunction({
      name: 'clearCollection',
      data: { collectionName: name }
    });
    if (res.result && res.result.ok) {
      console.log('[clearCloud] ' + name + ' 已清除 ' + res.result.deleted + ' 条旧数据');
    } else {
      console.warn('[clearCloud] 云函数返回异常:', res);
    }
  } catch (e) {
    console.warn('[clearCloud] 云函数调用失败:', e);
    // 回退到客户端逐条删除
    const all = await fetchCloudCollection(name);
    if (all.length === 0) return;
    let deleted = 0;
    const BATCH = 20;
    for (let i = 0; i < all.length; i += BATCH) {
      const batch = all.slice(i, i + BATCH);
      const results = await Promise.allSettled(
        batch.map(item => getDb().collection(name).doc(item._id).remove())
      );
      for (let j = 0; j < results.length; j++) {
        if (results[j].status === 'fulfilled') deleted++;
      }
    }
    console.log('[clearCloud] fallback 已清除 ' + deleted + ' 条');
  }
}

async function importToCloud(name, data) {
  const db = getDb();
  if (!db) throw new Error('云开发未初始化');
  const BATCH = 50;
  let failed = 0;
  for (let i = 0; i < data.length; i += BATCH) {
    const batch = data.slice(i, i + BATCH);
    const results = await Promise.allSettled(batch.map(item => db.collection(name).add({ data: item })));
    for (let j = 0; j < results.length; j++) {
      if (results[j].status === 'rejected') {
        failed++;
        console.warn('云端写入失败:', results[j].reason);
      }
    }
  }
  if (failed > 0) {
    console.warn('共 ' + failed + ' 条记录云端写入失败');
  }
}

// ── 数据加载 ──

// 优先从云数据库读取，失败时回退到本地 Storage
// 使用 Promise 锁避免竞态：多次调用共享同一请求，数据加载完才标记完成
function checkStoredData() {
  if (_storagePromise) return _storagePromise;

  _storagePromise = (async () => {
    try {
      const [costs, orders, projects] = await Promise.all([
        fetchCloudCollection('costs'),
        fetchCloudCollection('orders'),
        fetchCloudCollection('projects')
      ]);

      if (costs && costs.length && costs.length >= tryGetLocalLength('imported_costs')) {
        DATA.costStandards = costs;
        DATA._usingImportedCosts = true;
      }
      if (orders && orders.length && orders.length >= tryGetLocalLength('imported_orders')) {
        DATA.pendingOrders = orders;
        DATA._usingImportedOrders = true;
      }
      console.log('[DEBUG] 云端 projects 条数:', (projects && projects.length) || 0);
      if (projects && projects.length && projects.length >= tryGetLocalLength('imported_projects')) {
        console.log('[DEBUG] projectNumbers ← 云端数据, 条数:', projects.length);
        DATA.projectNumbers = projects;
        DATA._usingImportedProjects = true;
      }
    } catch (e) {
      console.warn('云数据库读取失败，回退到本地:', e);
    }
    // 云端未加载成功的数据类型，回退到本地 Storage
    loadFromLocalStorage();
  })();

  return _storagePromise;
}

function loadFromLocalStorage() {
  try {
    // 仅在云端未成功加载时才从本地回退，避免本地旧数据覆盖云端新数据
    if (!DATA.costStandards || !DATA._usingImportedCosts) {
      var storedCosts = wx.getStorageSync('imported_costs');
      if (storedCosts && storedCosts.length) {
        DATA.costStandards = storedCosts;
        DATA._usingImportedCosts = true;
      }
    }
    if (!DATA.pendingOrders || !DATA._usingImportedOrders) {
      var storedOrders = wx.getStorageSync('imported_orders');
      if (storedOrders && storedOrders.length) {
        DATA.pendingOrders = storedOrders;
        DATA._usingImportedOrders = true;
      }
    }
    if (!DATA.projectNumbers || !DATA._usingImportedProjects) {
      var storedProjects = wx.getStorageSync('imported_projects');
      console.log('[DEBUG] 本地 imported_projects 条数:', (storedProjects && storedProjects.length) || 0);
      if (storedProjects && storedProjects.length) {
        console.log('[DEBUG] projectNumbers ← 本地存储, 条数:', storedProjects.length);
        DATA.projectNumbers = storedProjects;
        DATA._usingImportedProjects = true;
      }
    }
  } catch (e) {
    console.warn('本地数据读取失败:', e);
  }
}

// 核心数据加载
async function loadCore() {
  await checkStoredData();

  if (!DATA.costStandards) {
    DATA.costStandards = require('../data/cost-standards.js');
  }
  if (!DATA.pendingOrders) {
    DATA.pendingOrders = require('../data/pending-orders.js');
  }
  if (!DATA.projectSummary) {
    DATA.projectSummary = require('../data/project-summary.js');
  }
  return DATA;
}

// 工程编号分片加载（仅当云端和本地都没有时才加载内置数据）
function loadChunks(files, idx) {
  if (idx >= files.length) return Promise.resolve(DATA);
  return yieldToMain(300).then(() => {
    try {
      const chunk = require('../data/' + files[idx]);
      console.log('[DEBUG] 加载分片文件 ' + files[idx] + ', 条数:', (chunk && chunk.length) || 0);
      if (!DATA.projectNumbers) DATA.projectNumbers = [];
      DATA.projectNumbers.push.apply(DATA.projectNumbers, chunk);
    } catch (e) {
      console.error('chunk load error:', files[idx], e);
    }
    return loadChunks(files, idx + 1);
  });
}

function loadProjectChunks() {
  return loadCore().then(() => {
    if (DATA.projectNumbers) return DATA;
    if (_projectPromise) return _projectPromise;

    _projectPromise = Promise.resolve().then(function() {
      if (DATA.projectNumbers) return DATA;
      var chunkFiles = require('../data/project-numbers-index.js');
      return loadChunks(chunkFiles, 0);
    });

    return _projectPromise;
  });
}

function loadData() {
  return loadProjectChunks();
}

function resetDataCache() {
  _corePromise = null;
  _projectPromise = null;
  _storagePromise = null;
  DATA.costStandards = null;
  DATA.pendingOrders = null;
  DATA.projectNumbers = null;
  DATA.projectSummary = null;
  DATA._usingImportedCosts = false;
  DATA._usingImportedOrders = false;
  DATA._usingImportedProjects = false;
}

// ── 数据访问 ──

function getCostStandards(year) {
  if (!DATA.costStandards) return [];
  if (year) return DATA.costStandards.filter(d => d.year === year);
  return DATA.costStandards;
}

function getPendingOrders() {
  return DATA.pendingOrders || [];
}

function getPendingOrderStats() {
  var orders = DATA.pendingOrders || [];
  var typeStats = {};
  var totalOrders = 0;
  var totalQuantity = 0;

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
  }

  if (summaryQty > 0) {
    totalOrders = summaryQty;
    totalQuantity = summaryQty;
  }

  return { total: totalOrders, totalQuantity: totalQuantity, typeStats: typeStats };
}

function getProjectStats() {
  if (DATA.projectNumbers) {
    var projects = DATA.projectNumbers;
    var statusStats = {};
    var sheetStats = {};
    for (var i = 0; i < projects.length; i++) {
      var p = projects[i];
      var st = p.status || '未知';
      statusStats[st] = (statusStats[st] || 0) + 1;
      sheetStats[p.sourceSheet] = (sheetStats[p.sourceSheet] || 0) + 1;
    }
    return { total: projects.length, statusStats: statusStats, sheetCount: Object.keys(sheetStats).length };
  }
  if (DATA.projectSummary) {
    return {
      total: DATA.projectSummary.total,
      statusStats: DATA.projectSummary.statusStats,
      sheetCount: DATA.projectSummary.sheetCount,
    };
  }
  return { total: 0, statusStats: {}, sheetCount: 0 };
}

function searchProjects({ keyword, installType, deviceModel, status, isPurchased, sourceSheet, projectNo }) {
  let list = DATA.projectNumbers || [];
  console.log('[DEBUG] searchProjects: DATA.projectNumbers 条数:', (DATA.projectNumbers && DATA.projectNumbers.length) || 0, '来源:', DATA._usingImportedProjects ? '导入' : '内置');
  if (keyword) {
    const kw = keyword.toLowerCase();
    const searchFields = ['demandNo', 'customerProjectName', 'accountManager', 'contactPerson', 'networkElementNo', 'newProjectNo', 'originalProjectNo'];
    list = list.filter(item => searchFields.some(f => String(item[f] || '').toLowerCase().includes(kw)));
  }
  if (installType) list = list.filter(item => item.installType === installType);
  if (deviceModel) list = list.filter(item => item.deviceModel === deviceModel);
  if (status) list = list.filter(item => item.status === status);
  if (isPurchased) list = list.filter(item => item.isPurchased === isPurchased);
  if (sourceSheet) list = list.filter(item => item.sourceSheet === sourceSheet);
  if (projectNo) list = list.filter(item => item.newProjectNo === projectNo);
  return list;
}

function searchOrders(opts) {
  var list = DATA.pendingOrders || [];
  if (opts.keyword) {
    var kw = opts.keyword.toLowerCase();
    list = list.filter(function(item) {
      return String(item.orderName || '').toLowerCase().indexOf(kw) !== -1 ||
        String(item.progress || '').toLowerCase().indexOf(kw) !== -1 ||
        String(item.deviceType || '').toLowerCase().indexOf(kw) !== -1;
    });
  }
  if (opts.deviceType) list = list.filter(function(item) { return item.deviceType === opts.deviceType; });
  if (opts.type) list = list.filter(function(item) { return item.type === opts.type; });
  return list;
}

function getFilterOptions() {
  const projects = DATA.projectNumbers || [];
  const orders = DATA.pendingOrders || [];
  const dedupe = arr => Array.from(new Set(arr.filter(Boolean)));
  return {
    installTypes: dedupe(projects.map(p => p.installType)),
    deviceModels: dedupe(projects.map(p => p.deviceModel)),
    statuses: dedupe(projects.map(p => p.status)),
    isPurchasedOpts: dedupe(projects.map(p => p.isPurchased)),
    sourceSheets: dedupe(projects.map(p => p.sourceSheet)),
    projectNos: dedupe(projects.map(p => p.newProjectNo)),
    orderDeviceTypes: dedupe(orders.map(o => o.deviceType)),
    orderTypes: dedupe(orders.map(o => o.type)),
  };
}

module.exports = {
  loadData,
  loadCore,
  loadProjectChunks,
  resetDataCache,
  getCostStandards,
  getPendingOrders,
  getPendingOrderStats,
  getProjectStats,
  searchProjects,
  searchOrders,
  getFilterOptions,
  fetchCloudCollection,
  clearCloudCollection,
  importToCloud,
};
