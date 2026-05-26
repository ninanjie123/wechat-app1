const { WELCOME, buildHistory } = require('../../utils/ai-chat');

Component({
  data: {
    visible: false,
    messages: [WELCOME],
    inputValue: '',
    sending: false,
    scrollToView: '',
    radiateFar: [],
    radiateMid: [],
    radiateNear: [],
  },

  attached() {
    const radiateFar = [];
    const radiateMid = [];
    const radiateNear = [];
    for (let i = 0; i < 30; i++) {
      const angle = (i / 30) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      radiateFar.push({
        x: Math.round(Math.cos(angle) * 90),
        y: Math.round(Math.sin(angle) * 90),
        delay: (Math.random() * 0.25).toFixed(2),
        hue: Math.round((i * 37 + 160) % 360),
      });
    }
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      radiateMid.push({
        x: Math.round(Math.cos(angle) * 55),
        y: Math.round(Math.sin(angle) * 55),
        delay: (Math.random() * 0.25).toFixed(2),
        hue: Math.round((i * 53 + 190) % 360),
      });
    }
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      radiateNear.push({
        x: Math.round(Math.cos(angle) * 28),
        y: Math.round(Math.sin(angle) * 28),
        delay: (Math.random() * 0.2).toFixed(2),
        hue: Math.round((i * 70 + 210) % 360),
      });
    }
    this.setData({ radiateFar, radiateMid, radiateNear });
  },

  methods: {
    toggle() {
      const visible = !this.data.visible;
      this.setData({ visible });
      this.triggerEvent(visible ? 'open' : 'close');
    },

    close() {
      this.setData({ visible: false });
      this.triggerEvent('close');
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

      wx.cloud.callFunction({
        name: 'aiChat',
        data: { messages: buildHistory(msgs) },
        success(res) {
          if (res.result && res.result.ok) {
            const aiMsg = { role: 'ai', content: res.result.answer };
            const newMsgs = that.data.messages.concat(aiMsg);
            that.setData({ messages: newMsgs, sending: false, scrollToView: 'msg-' + (newMsgs.length - 1) });
          } else {
            const err = (res.result && res.result.error) || '服务异常';
            that.setData({ messages: that.data.messages.concat({ role: 'ai', content: '抱歉，' + err }), sending: false });
          }
        },
        fail(err) {
          console.error('[aiChat] 云函数调用失败:', err);
          that.setData({ messages: that.data.messages.concat({ role: 'ai', content: '网络异常，请检查云开发是否就绪' }), sending: false });
        },
      });
    },
  },
});
