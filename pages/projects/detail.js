// pages/projects/detail.js — 工程编号详情页
const { searchProjects, loadData } = require('../../utils/data');
const { addSpacing } = require('../../utils/heti-spacing');

Page({
  data: {
    loading: true,
    project: null,
    basicFields: [],
    techFields: [],
    statusFields: [],
  },

  onLoad(options) {
    const that = this;
    const idx = parseInt(options.index);
    loadData().then(() => {
      // 优先从列表页缓存的当前视图获取
      const app = getApp();
      const cached = (app.globalData._currentProjects || []);
      const list = cached.length ? cached : searchProjects({});
      const project = list[idx];
      if (!project) {
        wx.showToast({ title: '记录不存在', icon: 'none' });
        return;
      }

      const fieldDefs = [
        { label: '序号', key: 'seq' },
        { label: '需求单号', key: 'demandNo' },
        { label: '客户名称/项目名称', key: 'customerProjectName' },
        { label: '客户经理', key: 'accountManager' },
        { label: '用户', key: 'contactPerson' },
        { label: '安装类型', key: 'installType' },
        { label: '设备型号', key: 'deviceModel' },
        { label: '网元号', key: 'networkElementNo' },
        { label: '序列号', key: 'serialNo' },
        { label: '数量', key: 'quantity' },
        { label: '新工程编号', key: 'newProjectNo' },
        { label: '原工程编号', key: 'originalProjectNo' },
        { label: '状态', key: 'status' },
        { label: '是否采购', key: 'isPurchased' },
        { label: '备注', key: 'remark' },
      ];

      const basicFields = fieldDefs.slice(0, 5).map(f => ({
        label: f.label,
        value: addSpacing(String(project[f.key] || '-')),
      }));
      const techFields = fieldDefs.slice(5, 10).map(f => ({
        label: f.label,
        value: addSpacing(String(project[f.key] || '-')),
      }));
      const statusFields = fieldDefs.slice(10, 15).map(f => ({
        label: f.label,
        value: addSpacing(String(project[f.key] || '-')),
      }));

      this.setData({ loading: false, project, basicFields, techFields, statusFields });
      wx.setNavigationBarTitle({ title: project.customerProjectName ? project.customerProjectName.slice(0, 16) : '详情' });
    });
  },
});
