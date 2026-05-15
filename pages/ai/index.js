// pages/ai/index.js
Page({
  data: {
    messages: [],
    inputValue: '',
    sending: false,
    scrollToView: '',
  },

  onLoad() {
    this.setData({
      messages: [{
        role: 'ai',
        content: '你好！我是 CPE 项目管理助手 🤖\n\n你可以问我：\n• 目前有多少活跃工单？\n• 工程完工率是多少？\n• 2025年的费用标准是什么？\n• 哪些工程正在施工中？',
      }],
    });
  },

  onInput(e) {
    this.setData({ inputValue: e.detail.value });
  },

  onSend() {
    const that = this;
    const text = that.data.inputValue.trim();
    if (!text || that.data.sending) return;

    const userMsg = { role: 'user', content: text };
    const msgs = that.data.messages.concat(userMsg);
    that.setData({ messages: msgs, inputValue: '', sending: true, scrollToView: 'msg-' + (msgs.length - 1) });

    // 构建给 AI 的对话历史（只传 user + ai 消息）
    const history = [];
    for (let i = 0; i < msgs.length; i++) {
      if (msgs[i].role === 'user' || msgs[i].role === 'ai') {
        history.push({ role: msgs[i].role === 'ai' ? 'assistant' : 'user', content: msgs[i].content });
      }
    }

    wx.cloud.callFunction({
      name: 'aiChat',
      data: { messages: history },
      success(res) {
        if (res.result && res.result.ok) {
          const aiMsg = { role: 'ai', content: res.result.answer };
          const newMsgs = that.data.messages.concat(aiMsg);
          that.setData({ messages: newMsgs, sending: false, scrollToView: 'msg-' + (newMsgs.length - 1) });
        } else {
          const err = (res.result && res.result.error) || '服务异常';
          const errMsg = { role: 'ai', content: '抱歉，' + err };
          that.setData({ messages: that.data.messages.concat(errMsg), sending: false });
        }
      },
      fail(err) {
        console.error('云函数调用失败:', err);
        const errMsg = { role: 'ai', content: '网络异常，请检查云开发是否就绪' };
        that.setData({ messages: that.data.messages.concat(errMsg), sending: false });
      },
    });
  },

  onConfirm() {
    // 用于清空输入框后的重新输入
  },
});
