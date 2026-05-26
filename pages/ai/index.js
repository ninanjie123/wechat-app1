// pages/ai/index.js
const { createChatBehavior } = require('../../utils/ai-chat');

Page({
  behaviors: [createChatBehavior()],

  onConfirm() {
    // 保留为空：回车后清空输入框时触发，无需额外操作
  },
});
