Component({
  data: {
    visible: false,
    messages: [],
    inputValue: '',
    sending: false,
    scrollToView: '',
    radiateFar: [],
    radiateMid: [],
    radiateNear: [],
  },

  attached() {
    // 生成大量向外辐射的粒子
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
    this.setData({ radiateFar, radiateMid, radiateNear,
      messages: [{
        role: 'ai',
        content: '你好！我是 CPE 项目管理助手\n\n你可以问我：\n• 目前有多少活跃工单？\n• 工程完工率是多少？\n• 2025年的费用标准是什么？\n• 哪些工程正在施工中？',
      }],
    });
  },

  methods: {
    noop() {},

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
      const text = this.data.inputValue.trim();
      if (!text || this.data.sending) return;

      const userMsg = { role: 'user', content: text };
      const msgs = this.data.messages.concat(userMsg);
      this.setData({ messages: msgs, inputValue: '', sending: true, scrollToView: 'msg-' + (msgs.length - 1) });

      const history = [];
      for (let i = 0; i < msgs.length; i++) {
        if (msgs[i].role === 'user' || msgs[i].role === 'ai') {
          history.push({ role: msgs[i].role === 'ai' ? 'assistant' : 'user', content: msgs[i].content });
        }
      }

      wx.cloud.callFunction({
        name: 'aiChat',
        data: { messages: history },
        success: (res) => {
          if (res.result && res.result.ok) {
            const aiMsg = { role: 'ai', content: res.result.answer };
            const newMsgs = this.data.messages.concat(aiMsg);
            this.setData({ messages: newMsgs, sending: false, scrollToView: 'msg-' + (newMsgs.length - 1) });
          } else {
            const err = (res.result && res.result.error) || '服务异常';
            this.setData({ messages: this.data.messages.concat({ role: 'ai', content: '抱歉，' + err }), sending: false });
          }
        },
        fail: (err) => {
          console.error('云函数调用失败:', err);
          this.setData({ messages: this.data.messages.concat({ role: 'ai', content: '网络异常，请检查云开发是否就绪' }), sending: false });
        },
      });
    },
  },
});
