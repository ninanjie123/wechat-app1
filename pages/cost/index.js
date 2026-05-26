// pages/cost/index.js — 项目清算页
var data = require('../../utils/data');
var XLSX = require('../../libs/xlsx');

var COST_TYPE_MAP = {
  '新建': '仅 CPE 安装',
  '扩容': '扩容板卡',
};

function mapToCostType(installType) {
  if (!installType) return '';
  if (COST_TYPE_MAP[installType]) return COST_TYPE_MAP[installType];
  if (installType.indexOf('上联') !== -1 || installType.indexOf('优化') !== -1 ||
      installType.indexOf('光路') !== -1) return '仅配置上联';
  return '';
}

function toFixed2(n) {
  return Math.round(n * 100) / 100;
}

function fmtMoney(n) {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function toArrayBuffer(uint8) {
  if (!(uint8 instanceof Uint8Array)) {
    uint8 = new Uint8Array(uint8);
  }
  return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength);
}

Page({
  data: {
    loading: true,
    tab: 'standard',
    selectedYear: 0,
    selectedType: '',
    costInfo: null,
    years: [2024, 2025],
    types: ['仅 CPE 安装', '扩容板卡', '仅配置上联'],
    formulaNotes: '',
    projectStats: [],
    statsYear: 0,
    statsSummary: { cpe: 0, board: 0, uplink: 0, totalAmount: 0 },
    exporting: false,
  },

  _loaded: false,

  loadCostData: function() {
    var that = this;
    // 成本页仅需核心数据（费用标准 + 待做工单 + 工程汇总，~3KB），
    // 不需要加载全部工程分片（~238KB）
    data.loadCore().then(function() {
      that.setData({ loading: false });
      that.onSelectYear({ currentTarget: { dataset: { year: 2025 } } });
      that.onSelectType({ currentTarget: { dataset: { type: '仅 CPE 安装' } } });
      that.calcProjectStats();
    }).catch(function(err) {
      console.error('数据加载失败:', err);
      wx.showToast({ title: '数据加载失败', icon: 'none' });
      that.setData({ loading: false });
    });
  },

  onLoad: function() {
    this._loaded = true;
    this.loadCostData();
  },

  onShow: function() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
    // 避免每次切 Tab 都重新加载数据
    if (this._loaded) {
      this.refreshStatus();
      return;
    }
    this._loaded = true;
    this.loadCostData();
  },

  // 轻量刷新：同步导入数据状态，不重新加载全部数据
  refreshStatus: function() {
    var imported = wx.getStorageSync('imported_costs');
    if (imported && imported.length > 0) {
      this.updateCost();
    }
  },

  onSwitchTab: function(e) {
    var tab = e.currentTarget.dataset.tab;
    this.setData({ tab: tab });
  },

  onSelectYear: function(e) {
    var year = e.currentTarget.dataset.year;
    this.setData({ selectedYear: year });
    this.updateCost();
  },

  onSelectType: function(e) {
    var type = e.currentTarget.dataset.type;
    this.setData({ selectedType: type });
    this.updateCost();
  },

  onSelectStatsYear: function(e) {
    var year = e.currentTarget.dataset.year;
    this.setData({ statsYear: year });
    this.calcProjectStats();
  },

  updateCost: function() {
    var selectedYear = this.data.selectedYear;
    var selectedType = this.data.selectedType;
    if (!selectedYear || !selectedType) return;

    var list = data.getCostStandards(selectedYear);
    var cost = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === selectedType) {
        cost = list[i];
        break;
      }
    }

    if (cost) {
      var formatted = {
        constructionCost: fmtMoney(cost.constructionCost),
        discountRate: cost.discountRate,
        discountedCost: fmtMoney(cost.discountedCost),
        safetyProductionFee: fmtMoney(cost.safetyProductionFee),
        total: fmtMoney(cost.total),
        discountedTotal: fmtMoney(cost.discountedTotal),
      };
      this.setData({
        costInfo: formatted,
        formulaNotes: this.getFormulas(formatted),
      });
    } else {
      this.setData({ costInfo: null, formulaNotes: '' });
    }
  },

  calcProjectStats: function() {
    var that = this;
    data.loadProjectChunks().then(function() {
      var projects = data.searchProjects({});
      var year = that.data.statsYear || that.data.years[that.data.years.length - 1];
      if (!that.data.statsYear) that.setData({ statsYear: year });

      // Filter projects by year: match sourceSheet starting with year's last 2 digits + "SH"
      var yearPrefix = String(year).slice(2) + 'SH';
      var filtered = [];
      for (var i = 0; i < projects.length; i++) {
        var ss = projects[i].sourceSheet || '';
        if (ss.indexOf(yearPrefix) === 0) filtered.push(projects[i]);
      }

      var costs = data.getCostStandards(year);
      var costMap = {};
      for (var c = 0; c < costs.length; c++) {
        costMap[costs[c].name] = costs[c];
      }

      // Group by project number (skip values containing Chinese characters)
      var projectMap = {};
      for (var j = 0; j < filtered.length; j++) {
        var p = filtered[j];
        var pno = p.newProjectNo;
        if (!pno || /[^\x00-\x7F]/.test(pno)) continue;
        var ct = mapToCostType(p.installType);
        if (!ct) continue;

        if (!projectMap[pno]) {
          projectMap[pno] = { cpe: 0, board: 0, uplink: 0 };
        }
        if (ct === '仅 CPE 安装') projectMap[pno].cpe++;
        else if (ct === '扩容板卡') projectMap[pno].board++;
        else if (ct === '仅配置上联') projectMap[pno].uplink++;
      }

      // Calculate amounts
      var cpeCost = costMap['仅 CPE 安装'] ? costMap['仅 CPE 安装'].discountedTotal : 0;
      var boardCost = costMap['扩容板卡'] ? costMap['扩容板卡'].discountedTotal : 0;
      var uplinkCost = costMap['仅配置上联'] ? costMap['仅配置上联'].discountedTotal : 0;

      var summary = { cpe: 0, board: 0, uplink: 0, totalAmount: 0 };
      var statsList = [];
      var keys = Object.keys(projectMap).sort();
      for (var k = 0; k < keys.length; k++) {
        var pno = keys[k];
        var m = projectMap[pno];
        var amount = toFixed2(m.cpe * cpeCost + m.board * boardCost + m.uplink * uplinkCost);
        statsList.push({
          projectNo: pno,
          cpe: m.cpe,
          board: m.board,
          uplink: m.uplink,
          amount: fmtMoney(amount),
        });
        summary.cpe += m.cpe;
        summary.board += m.board;
        summary.uplink += m.uplink;
      }
      summary.totalAmount = fmtMoney(summary.cpe * cpeCost + summary.board * boardCost + summary.uplink * uplinkCost);

      that.setData({ projectStats: statsList, statsSummary: summary });
    });
  },

  getFormulas: function(cost) {
    return [
      { formula: '折后建安', detail: cost.constructionCost + ' × ' + cost.discountRate + ' = ' + cost.discountedCost },
      { formula: '合计', detail: cost.constructionCost + ' + ' + cost.safetyProductionFee + ' = ' + cost.total },
      { formula: '折后合计', detail: cost.discountedCost + ' + ' + cost.safetyProductionFee + ' = ' + cost.discountedTotal },
    ];
  },

  onExport: function() {
    var that = this;
    if (that.data.exporting) return;
    that.setData({ exporting: true });

    data.loadProjectChunks().then(function() {
      try {
        var wb = XLSX.utils.book_new();

        // Sheet 1: 费用明细
        var costSheetData = that.buildCostSheet();
        var ws1 = XLSX.utils.aoa_to_sheet(costSheetData);
        ws1['!cols'] = [
          { wch: 8 }, { wch: 16 }, { wch: 18 }, { wch: 12 },
          { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 18 }
        ];
        XLSX.utils.book_append_sheet(wb, ws1, '费用明细');

        // Sheet 2: 项目统计
        var statsSheetData = that.buildStatsSheet();
        var ws2 = XLSX.utils.aoa_to_sheet(statsSheetData);
        ws2['!cols'] = [
          { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }
        ];
        XLSX.utils.book_append_sheet(wb, ws2, '项目统计');

        // Write to file
        var wbout = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
        var fs = wx.getFileSystemManager();
        var filePath = wx.env.USER_DATA_PATH + '/项目清算报告.xlsx';
        try { fs.unlinkSync(filePath); } catch (e) { /* ignore */ }
        fs.writeFileSync(filePath, toArrayBuffer(wbout));

        that.setData({ exporting: false });
        wx.openDocument({
          filePath: filePath,
          showMenu: true,
          fileType: 'xlsx',
          fail: function(err) {
            console.error('打开文件失败:', err);
            wx.showToast({ title: '文件已生成，请在目录中查看', icon: 'none' });
          }
        });
      } catch (e) {
        that.setData({ exporting: false });
        console.error('导出失败:', e);
        wx.showToast({ title: '导出失败，请重试', icon: 'none' });
      }
    }).catch(function(err) {
      that.setData({ exporting: false });
      console.error('数据加载失败:', err);
      wx.showToast({ title: '数据加载失败，请稍后重试', icon: 'none' });
    });
  },

  buildCostSheet: function() {
    var COST_TYPES = ['仅 CPE 安装', '扩容板卡', '仅配置上联'];
    var YEARS = [2024, 2025];
    var rows = [];
    rows.push(['年度', '费用类型', '建筑安装工程费(元)', '折扣率', '折后建安(元)', '安全生产费(元)', '合计(元)', '折后合计(含税)']);

    for (var yi = 0; yi < YEARS.length; yi++) {
      var year = YEARS[yi];
      var allCosts = data.getCostStandards(year);
      var costMap = {};
      for (var i = 0; i < allCosts.length; i++) {
        costMap[allCosts[i].name] = allCosts[i];
      }
      for (var ti = 0; ti < COST_TYPES.length; ti++) {
        var type = COST_TYPES[ti];
        var c = costMap[type];
        if (!c) continue;
        rows.push([
          year, c.name,
          toFixed2(c.constructionCost),
          (c.discountRate * 100).toFixed(2) + '%',
          toFixed2(c.discountedCost),
          toFixed2(c.safetyProductionFee),
          toFixed2(c.total),
          toFixed2(c.discountedTotal)
        ]);
      }
    }
    return rows;
  },

  buildStatsSheet: function() {
    var COST_TYPES = ['仅 CPE 安装', '扩容板卡', '仅配置上联'];
    var YEARS = [2024, 2025];
    var rows = [];
    var allProjects = data.searchProjects({});

    for (var yi = 0; yi < YEARS.length; yi++) {
      var year = YEARS[yi];
      var yearPrefix = String(year).slice(2) + 'SH';

      var filtered = [];
      for (var i = 0; i < allProjects.length; i++) {
        var ss = allProjects[i].sourceSheet || '';
        if (ss.indexOf(yearPrefix) === 0) filtered.push(allProjects[i]);
      }

      var costs = data.getCostStandards(year);
      var costMap = {};
      for (var c = 0; c < costs.length; c++) {
        costMap[costs[c].name] = costs[c];
      }

      var projectMap = {};
      for (var j = 0; j < filtered.length; j++) {
        var p = filtered[j];
        var pno = p.newProjectNo;
        if (!pno || /[^\x00-\x7F]/.test(pno)) continue;
        var ct = mapToCostType(p.installType);
        if (!ct) continue;
        if (!projectMap[pno]) {
          projectMap[pno] = { cpe: 0, board: 0, uplink: 0 };
        }
        if (ct === '仅 CPE 安装') projectMap[pno].cpe++;
        else if (ct === '扩容板卡') projectMap[pno].board++;
        else if (ct === '仅配置上联') projectMap[pno].uplink++;
      }

      var cpeCost = costMap['仅 CPE 安装'] ? costMap['仅 CPE 安装'].discountedTotal : 0;
      var boardCost = costMap['扩容板卡'] ? costMap['扩容板卡'].discountedTotal : 0;
      var uplinkCost = costMap['仅配置上联'] ? costMap['仅配置上联'].discountedTotal : 0;

      rows.push([year + '年各工程编号及数量金额', '', '', '', '']);
      rows.push(['工程编号', 'CPE安装(个)', '扩容板卡(个)', '配置上联(个)', '金额(元)']);

      var summary = { cpe: 0, board: 0, uplink: 0, totalAmount: 0 };
      var keys = Object.keys(projectMap).sort();

      for (var k = 0; k < keys.length; k++) {
        var pno = keys[k];
        var m = projectMap[pno];
        var amount = toFixed2(m.cpe * cpeCost + m.board * boardCost + m.uplink * uplinkCost);
        rows.push([pno, m.cpe, m.board, m.uplink, amount]);
        summary.cpe += m.cpe;
        summary.board += m.board;
        summary.uplink += m.uplink;
        summary.totalAmount += amount;
      }

      rows.push(['合计', summary.cpe, summary.board, summary.uplink, toFixed2(summary.totalAmount)]);
      rows.push(['', '', '', '', '']);
    }

    return rows;
  },
});
