/**
 * 数据导入脚本：将 Excel 表格转换为小程序可用的 JSON 数据
 * 用法：node scripts/import-data.js
 * 依赖：npm install xlsx
 */

const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const OUTPUT_DIR = path.join(__dirname, '..', 'data');

// 确保输出目录存在
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

// ============================================================
// 1. 费用标准表
// ============================================================
function importCostTable() {
  console.log('\n=== 导入费用标准表 ===');
  const wb = XLSX.readFile(path.join(DATA_DIR, '费用标准表.xls'));
  const allData = [];

  wb.SheetNames.forEach(sheetName => {
    // 只处理年份 sheet
    if (!/^\d{4}$/.test(sheetName)) return;

    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

    // 找到表头行
    let headerRow = -1;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.some(cell => String(cell).includes('名称') || String(cell).includes('建筑安装工程费'))) {
        headerRow = i;
        break;
      }
    }
    if (headerRow < 0) return;

    const headers = rows[headerRow].map(h => String(h).trim());

    // 列映射
    const nameIdx = headers.findIndex(h => h === '名称');
    const costIdx = headers.findIndex(h => h.includes('建筑安装工程费'));
    const rateIdx = headers.findIndex(h => h.includes('折扣率'));
    const discountedIdx = headers.findIndex(h => h.includes('折后建安'));
    const safetyIdx = headers.findIndex(h => h.includes('安全生产费'));
    const totalIdx = headers.findIndex(h => h === '合计' || h.startsWith('合计'));
    const discountedTotalIdx = headers.findIndex(h => h.includes('折后合计'));

    for (let i = headerRow + 1; i < rows.length; i++) {
      const row = rows[i];
      const name = String(row[nameIdx] || '').trim();
      // 只保留标准的3种费用类型，过滤掉工程编号等非费用数据
      const validNames = ['仅 CPE 安装', '扩容板卡', '仅配置上联'];
      if (!validNames.includes(name)) continue;

      const constructionCost = parseFloat(row[costIdx]) || 0;
      const discountRate = parseFloat(row[rateIdx]) || 0;
      const safetyProductionFee = parseFloat(row[safetyIdx]) || 0;

      // 计算列：若原始数据有空，根据公式补充
      // 折后建安 = 建筑安装工程费 * 折扣率
      let discountedCost = parseFloat(row[discountedIdx]);
      if (isNaN(discountedCost) && constructionCost > 0 && discountRate > 0) {
        discountedCost = Math.round(constructionCost * discountRate * 100) / 100;
      } else if (isNaN(discountedCost)) {
        discountedCost = 0;
      }
      // 合计 = 建筑安装工程费 + 安全生产费
      let total = parseFloat(row[totalIdx]);
      if (isNaN(total) && constructionCost > 0) {
        total = Math.round((constructionCost + safetyProductionFee) * 100) / 100;
      } else if (isNaN(total)) {
        total = 0;
      }
      // 折后合计 = 折后建安 + 安全生产费
      let discountedTotal = parseFloat(row[discountedTotalIdx]);
      if (isNaN(discountedTotal) && discountedCost > 0) {
        discountedTotal = Math.round((discountedCost + safetyProductionFee) * 100) / 100;
      } else if (isNaN(discountedTotal)) {
        discountedTotal = 0;
      }

      allData.push({
        name,
        constructionCost,
        discountRate,
        discountedCost,
        safetyProductionFee,
        total,
        discountedTotal,
        year: parseInt(sheetName),
      });
    }
  });

  const outPath = path.join(OUTPUT_DIR, 'cost-standards.js');
  fs.writeFileSync(outPath, 'module.exports = ' + JSON.stringify(allData, null, 2) + ';', 'utf-8');
  console.log(`  输出: cost-standards.js (${allData.length} 条记录)`);
  return allData;
}

// ============================================================
// 2. 工程编号表（拆分为小文件避免 WASM 超时）
// ============================================================
function importProjectTable() {
  console.log('\n=== 导入工程编号表 ===');
  const wb = XLSX.readFile(path.join(DATA_DIR, '工程编号表.xls'));
  const allData = [];

  // 不需要导入的 sheet
  const skipSheets = ['兼容性报表'];

  wb.SheetNames.forEach(sheetName => {
    if (skipSheets.includes(sheetName)) return;

    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

    // 找到表头行
    let headerRow = -1;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.some(cell => String(cell).includes('序号') || String(cell).includes('需求单号'))) {
        headerRow = i;
        break;
      }
    }
    if (headerRow < 0) return;

    const headers = rows[headerRow].map(h => String(h).trim());
    const fieldMap = {
      '序号': 'seq',
      '需求单号': 'demandNo',
      '客户名称项目名称项目': 'customerProjectName',
      '客户经理': 'accountManager',
      '用户': 'contactPerson',
      '安装类型': 'installType',
      '设备型号': 'deviceModel',
      '网元号': 'networkElementNo',
      '序列号': 'serialNo',
      '数量': 'quantity',
      '新工程编号': 'newProjectNo',
      '原工程编号': 'originalProjectNo',
      '状态': 'status',
      '是否采购': 'isPurchased',
      '备注': 'remark',
    };

    // 建立列索引
    const colIndex = {};
    headers.forEach((h, idx) => {
      const key = fieldMap[h];
      if (key) colIndex[key] = idx;
    });

    for (let i = headerRow + 1; i < rows.length; i++) {
      const row = rows[i];

      // 跳过完全空行
      const nonEmpty = row.filter(c => String(c).trim() !== '');
      if (nonEmpty.length === 0) continue;

      // 跳过序号不是数字的行（非数据行）
      const seqVal = parseInt(row[colIndex['seq']]);
      if (isNaN(seqVal) && seqVal !== 0) continue;

      const record = { sourceSheet: sheetName };
      Object.keys(colIndex).forEach(key => {
        const val = row[colIndex[key]];
        record[key] = val !== undefined && val !== null ? String(val).trim() : '';
      });

      allData.push(record);
    }
  });

  // 拆分为多个小文件（每 50 条一个），避免单个 require() 阻塞 WASM 主线程导致超时
  const CHUNK_SIZE = 50;
  const chunkFiles = [];

  for (let i = 0; i < allData.length; i += CHUNK_SIZE) {
    const chunk = allData.slice(i, i + CHUNK_SIZE);
    const chunkName = `project-numbers-${chunkFiles.length}.js`;
    const chunkPath = path.join(OUTPUT_DIR, chunkName);
    fs.writeFileSync(chunkPath, 'module.exports = ' + JSON.stringify(chunk) + ';', 'utf-8');
    chunkFiles.push(chunkName);
  }

  // 索引文件：列出所有分片文件名
  const indexPath = path.join(OUTPUT_DIR, 'project-numbers-index.js');
  fs.writeFileSync(indexPath, 'module.exports = ' + JSON.stringify(chunkFiles) + ';', 'utf-8');

  console.log(`  输出: project-numbers-index.js + ${chunkFiles.length} 个分片 (${allData.length} 条记录)`);
  return allData;
}

// ============================================================
// 3. 待做工单表
// ============================================================
function importPendingOrders() {
  console.log('\n=== 导入待做工单表 ===');
  const wb = XLSX.readFile(path.join(DATA_DIR, '待做工单表.xlsx'));
  const allData = [];

  // 只处理 Sheet1
  const ws = wb.Sheets['Sheet1'];
  if (!ws) {
    console.log('  未找到 Sheet1');
    return [];
  }

  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  // 找到表头行
  let headerRow = -1;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.some(cell => String(cell).includes('工单名称'))) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) return [];

  const headers = rows[headerRow].map(h => String(h).trim());

  // 列映射（跳过第4列 Unnamed: 3，即索引3）
  const nameIdx = headers.findIndex(h => h === '工单名称');
  const progressIdx = headers.findIndex(h => h === '施工进度');
  const deviceTypeIdx = headers.findIndex(h => h === '设备类型');
  const typeIdx = headers.findIndex(h => h === '类型');
  const quantityIdx = headers.findIndex(h => h === '数量');

  for (let i = headerRow + 1; i < rows.length; i++) {
    const row = rows[i];
    const orderName = String(row[nameIdx] || '').trim();
    if (!orderName) continue;

    allData.push({
      orderName,
      progress: String(row[progressIdx] || '').trim(),
      deviceType: String(row[deviceTypeIdx] || '').trim(),
      type: String(row[typeIdx] || '').trim(),
      quantity: parseInt(row[quantityIdx]) || 0,
    });
  }

  const outPath = path.join(OUTPUT_DIR, 'pending-orders.js');
  fs.writeFileSync(outPath, 'module.exports = ' + JSON.stringify(allData, null, 2) + ';', 'utf-8');
  console.log(`  输出: pending-orders.js (${allData.length} 条记录)`);
  return allData;
}

// ============================================================
// 主流程
// ============================================================
console.log('开始导入数据...\n');

const costData = importCostTable();
const projectData = importProjectTable();
const orderData = importPendingOrders();

console.log('\n=== 导入完成 ===');
console.log(`费用标准: ${costData.length} 条`);
console.log(`工程编号: ${projectData.length} 条`);
console.log(`待做工单: ${orderData.length} 条`);
