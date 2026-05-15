const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || 'sk-e6a284e08266450d8d9124c173690b0a';

const SYSTEM_PROMPT =
  '你是CPE工程管理助手，帮助用户查询和分析CPE项目管理数据。' +
  '你可以回答关于工程编号、待做工单、项目清算费用的问题。' +
  '回答简洁精准，用中文，数据用数字和百分比说话。' +
  '如果用户问的问题和数据无关，请友好地告诉对方你只擅长回答项目管理相关问题。';

// 实例级缓存：云函数热启动时复用，避免每次查库
let _cache = null;
let _cacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5分钟

async function fetchAll(collectionName) {
  const MAX = 100;
  let all = [];
  let skip = 0;
  while (true) {
    const res = await db.collection(collectionName).skip(skip).limit(MAX).get();
    if (!res.data || res.data.length === 0) break;
    all = all.concat(res.data);
    if (res.data.length < MAX) break;
    skip += MAX;
  }
  return all;
}

function buildDataContext(projects, orders, costs) {
  const ctx = [];

  const statusCounts = {};
  projects.forEach(p => {
    const s = p.status || '未知';
    statusCounts[s] = (statusCounts[s] || 0) + 1;
  });
  ctx.push('【工程数据】共 ' + projects.length + ' 条记录');
  ctx.push('状态分布: ' + JSON.stringify(statusCounts));

  const types = {};
  projects.forEach(p => {
    types[p.installType] = (types[p.installType] || 0) + 1;
  });
  ctx.push('安装类型分布: ' + JSON.stringify(types));

  let orderTotal = 0, orderActive = 0;
  const statusMap = {};
  orders.forEach(o => {
    orderTotal++;
    const t = o.status || o.type || '未知';
    statusMap[t] = (statusMap[t] || 0) + 1;
    if (t === '计划施工' || t === '正在施工') orderActive++;
  });
  ctx.push('【工单数据】共 ' + orderTotal + ' 条，活跃 ' + orderActive + ' 条');
  ctx.push('工单状态分布: ' + JSON.stringify(statusMap));

  if (costs.length > 0) {
    ctx.push('【费用标准】');
    costs.forEach(c => {
      ctx.push(c.year + '年 ' + c.name + ': 折后合计 ' + c.discountedTotal + ' 元');
    });
  }

  return ctx.join('\n');
}

async function getDataContext() {
  const now = Date.now();
  if (_cache && (now - _cacheTime) < CACHE_TTL) return _cache;

  const [projects, orders, costs] = await Promise.all([
    fetchAll('projects').catch(() => []),
    fetchAll('orders').catch(() => []),
    fetchAll('costs').catch(() => []),
  ]);

  _cache = buildDataContext(projects, orders, costs);
  _cacheTime = now;
  return _cache;
}

function callDeepSeek(messages) {
  return new Promise((resolve, reject) => {
    const https = require('https');
    const body = JSON.stringify({
      model: 'deepseek-chat',
      max_tokens: 1024,
      temperature: 0.3,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages,
      ],
    });

    const req = https.request({
      hostname: 'api.deepseek.com',
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + DEEPSEEK_API_KEY,
      },
      timeout: 15000,
    }, res => {
      let bodyStr = '';
      res.on('data', chunk => bodyStr += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(bodyStr);
          if (json.error) return reject(new Error(json.error.message));
          resolve(json.choices[0].message.content);
        } catch (e) {
          reject(new Error('解析 AI 响应失败'));
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('AI 响应超时')); });
    req.write(body);
    req.end();
  });
}

exports.main = async event => {
  const { messages } = event;
  if (!messages || !messages.length) {
    return { ok: false, error: '请输入问题' };
  }
  if (!DEEPSEEK_API_KEY) {
    return { ok: false, error: 'AI 服务未配置，请在云函数 index.js 中填入 DEEPSEEK_API_KEY' };
  }

  try {
    const dataContext = await getDataContext();

    const fullMessages = [
      { role: 'user', content: '以下是当前的CPE项目数据汇总：\n\n' + dataContext + '\n\n请根据以上数据回答问题。' },
      ...messages,
    ];

    const answer = await callDeepSeek(fullMessages);
    return { ok: true, answer };
  } catch (e) {
    console.error('aiChat error:', e);
    return { ok: false, error: e.message || 'AI 服务异常，请稍后重试' };
  }
};
