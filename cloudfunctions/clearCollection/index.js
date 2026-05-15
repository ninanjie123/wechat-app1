const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const { collectionName } = event;
  if (!collectionName) return { ok: false, deleted: 0, error: '缺少 collectionName' };

  const db = cloud.database();
  const MAX = 100;
  let deleted = 0;

  // 分批拉取并删除，直到集合为空
  while (true) {
    const res = await db.collection(collectionName).limit(MAX).get();
    if (!res.data || res.data.length === 0) break;

    const ids = res.data.map(r => r._id);
    const results = await Promise.allSettled(
      ids.map(id => db.collection(collectionName).doc(id).remove())
    );

    for (let i = 0; i < results.length; i++) {
      if (results[i].status === 'fulfilled') deleted++;
    }

    if (res.data.length < MAX) break;
  }

  return { ok: true, deleted };
};
