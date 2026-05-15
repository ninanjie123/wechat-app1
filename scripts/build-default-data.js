/**
 * scripts/build-default-data.js
 * 从桌面 Excel 文件生成默认数据 JS 文件
 *
 * 用法: node scripts/build-default-data.js
 *
 * 输入:
 *   C:\Users\10403\Desktop\小程序开发辅助文件\2.2 海缆CPE放装费用(3).xls
 *   C:\Users\10403\Desktop\小程序开发辅助文件\CPE工程编号2026年5月7日更新.xls
 *   C:\Users\10403\Desktop\小程序开发辅助文件\待做工单5.13更新.xlsx
 *
 * 输出:
 *   data/cost-standards.js      — 费用标准
 *   data/pending-orders.js      — 待做工单
 *   data/project-numbers-*.js   — 工程编号（分片）
 *   data/project-numbers-index.js — 分片索引
 *   data/project-summary.js     — 工程摘要
 */

const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const DESKTOP = 'C:/Users/10403/Desktop/小程序开发辅助文件';
const OUTPUT = path.join(__dirname, '..', 'data');

// ============================================================
// Field Maps (mirrors import/index.js)
// ============================================================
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

// ============================================================
// Helpers
// ============================================================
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
  var sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

// ============================================================
// 1. Parse Cost Standards (费用标准)
// ============================================================
function buildCostStandards() {
  console.log('1. 解析费用标准...');
  var files = fs.readdirSync(DESKTOP).filter(function(f) {
    return f.indexOf('海缆CPE放装费用') !== -1 && /\.xls$/.test(f);
  });

  if (files.length === 0) {
    console.error('  ✗ 未找到费用标准文件');
    return;
  }

  var filePath = path.join(DESKTOP, files[0]);
  console.log('  文件:', files[0]);
  var workbook = XLSX.readFile(filePath);
  var sheetNames = workbook.SheetNames;
  console.log('  Sheets:', sheetNames.join(', '));

  var allCosts = [];

  // Each sheet corresponds to a year
  for (var i = 0; i < sheetNames.length; i++) {
    var sName = sheetNames[i];
    var yearMatch = sName.match(/(\d{4})/);
    var year = yearMatch ? parseInt(yearMatch[1]) : 2025;
    var rows = parseSheetToArray(workbook, sName);
    console.log('  Sheet "' + sName + '": ' + rows.length + ' rows, year=' + year);

    for (var j = 0; j < rows.length; j++) {
      var normalized = normalizeRow(rows[j], COST_FIELD_MAP);
      if (!normalized.name) continue;
      // Convert string numbers to actual numbers
      normalized.constructionCost = Number(normalized.constructionCost) || 0;
      normalized.discountRate = Number(normalized.discountRate) || 0;
      normalized.discountedCost = Number(normalized.discountedCost) || 0;
      normalized.safetyProductionFee = Number(normalized.safetyProductionFee) || 0;
      normalized.total = Number(normalized.total) || 0;
      normalized.discountedTotal = Number(normalized.discountedTotal) || 0;
      normalized.year = year;
      allCosts.push(normalized);
    }
  }

  var output = 'module.exports = ' + JSON.stringify(allCosts, null, 2) + ';';
  fs.writeFileSync(path.join(OUTPUT, 'cost-standards.js'), output, 'utf8');
  console.log('  ✓ 生成 cost-standards.js (' + allCosts.length + ' 条)');
}

// ============================================================
// 2. Parse Projects (工程编号)
// ============================================================
function buildProjects() {
  console.log('2. 解析工程编号...');
  var files = fs.readdirSync(DESKTOP).filter(function(f) {
    return f.indexOf('CPE工程编号') !== -1 && f.indexOf('副本') === -1 && /\.xls$/.test(f);
  });

  if (files.length === 0) {
    console.error('  ✗ 未找到工程编号文件');
    return;
  }

  var filePath = path.join(DESKTOP, files[0]);
  console.log('  文件:', files[0]);
  var workbook = XLSX.readFile(filePath);
  var sheetNames = workbook.SheetNames;
  console.log('  Sheets:', sheetNames.join(', '));

  var allProjects = [];

  for (var i = 0; i < sheetNames.length; i++) {
    var sName = sheetNames[i];
    var rows = parseSheetToArray(workbook, sName);
    console.log('  Sheet "' + sName + '": ' + rows.length + ' rows');

    for (var j = 0; j < rows.length; j++) {
      var normalized = normalizeRow(rows[j], PROJECT_FIELD_MAP);
      // Add sourceSheet info for year filtering
      normalized.sourceSheet = sName;
      if (!normalized.seq) continue;  // skip empty rows
      // Ensure all string fields are trimmed
      Object.keys(normalized).forEach(function(k) {
        if (typeof normalized[k] === 'string') normalized[k] = normalized[k].trim();
      });
      allProjects.push(normalized);
    }
  }

  console.log('  总记录数: ' + allProjects.length);

  // Split into chunks of ~50 records each
  var CHUNK_SIZE = 50;
  var numChunks = Math.ceil(allProjects.length / CHUNK_SIZE);
  var indexList = [];

  for (var c = 0; c < numChunks; c++) {
    var chunkName = 'project-numbers-' + c + '.js';
    var chunk = allProjects.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
    var output = 'module.exports = ' + JSON.stringify(chunk) + ';';
    fs.writeFileSync(path.join(OUTPUT, chunkName), output, 'utf8');
    indexList.push(chunkName);
  }

  // Write index
  fs.writeFileSync(
    path.join(OUTPUT, 'project-numbers-index.js'),
    'module.exports = ' + JSON.stringify(indexList) + ';',
    'utf8'
  );

  // Clean up old chunk files
  var existingFiles = fs.readdirSync(OUTPUT).filter(function(f) {
    return /^project-numbers-\d+\.js$/.test(f);
  });
  existingFiles.forEach(function(f) {
    if (indexList.indexOf(f) === -1) {
      fs.unlinkSync(path.join(OUTPUT, f));
      console.log('  清理旧分片:', f);
    }
  });

  // Build project summary
  var statusStats = {};
  var sheetSet = {};
  for (var k = 0; k < allProjects.length; k++) {
    var st = allProjects[k].status || '未知';
    statusStats[st] = (statusStats[st] || 0) + 1;
    if (allProjects[k].sourceSheet) {
      sheetSet[allProjects[k].sourceSheet] = true;
    }
  }

  var summary = {
    total: allProjects.length,
    statusStats: statusStats,
    sheetCount: Object.keys(sheetSet).length,
  };
  fs.writeFileSync(
    path.join(OUTPUT, 'project-summary.js'),
    'module.exports = ' + JSON.stringify(summary, null, 2) + ';',
    'utf8'
  );

  console.log('  ✓ 生成 ' + numChunks + ' 个分片 + project-summary.js');
}

// ============================================================
// 3. Parse Pending Orders (待做工单)
// ============================================================
function buildOrders() {
  console.log('3. 解析待做工单...');
  var files = fs.readdirSync(DESKTOP).filter(function(f) {
    return f.indexOf('待做工单') !== -1 && /\.xlsx?$/.test(f);
  });

  if (files.length === 0) {
    console.error('  ✗ 未找到待做工单文件');
    return;
  }

  var filePath = path.join(DESKTOP, files[0]);
  console.log('  文件:', files[0]);
  var workbook = XLSX.readFile(filePath);
  var sheetNames = workbook.SheetNames;
  console.log('  Sheets:', sheetNames.join(', '));

  var allOrders = [];
  var usedSheets = [];

  // Try to find relevant sheets (exclude template/summary sheets)
  for (var i = 0; i < sheetNames.length; i++) {
    var sName = sheetNames[i];
    // Skip summary/template sheets
    if (sName.indexOf('合计') !== -1 || sName.indexOf('汇总') !== -1 || sName.indexOf('模板') !== -1) continue;
    var rows = parseSheetToArray(workbook, sName);

    for (var j = 0; j < rows.length; j++) {
      var normalized = normalizeRow(rows[j], ORDER_FIELD_MAP);
      if (!normalized.orderName && normalized.type !== '合计') continue;
      // Ensure numeric quantity
      if (normalized.quantity !== undefined) {
        normalized.quantity = Number(normalized.quantity) || 0;
      }
      // Trim strings
      Object.keys(normalized).forEach(function(k) {
        if (typeof normalized[k] === 'string') normalized[k] = normalized[k].trim();
      });
      allOrders.push(normalized);
    }

    if (rows.length > 0) usedSheets.push(sName + '(' + rows.length + '行)');
    console.log('  Sheet "' + sName + '": ' + rows.length + ' rows -> ' + allOrders.length + ' total');
  }

  var output = 'module.exports = ' + JSON.stringify(allOrders, null, 2) + ';';
  fs.writeFileSync(path.join(OUTPUT, 'pending-orders.js'), output, 'utf8');
  console.log('  ✓ 生成 pending-orders.js (' + allOrders.length + ' 条)');
}

// ============================================================
// Main
// ============================================================
console.log('===== 构建默认数据 =====\n');
buildCostStandards();
console.log('');
buildProjects();
console.log('');
buildOrders();
console.log('\n===== 完成 =====');
