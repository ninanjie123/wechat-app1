/**
 * utils/heti-spacing.js
 * 赫蹏 (Heti) 中西文混排自动间距 — 小程序适配版
 *
 * 在小程序中无法使用 DOM API，因此将 Heti 的 autoSpacing 逻辑
 * 改造为纯字符串处理函数，在数据层对文本进行间距处理。
 */

// CJK 字符范围
var CJK = (
  '⺀-⻿' +  // CJK Radicals Supplement
  '⼀-⿟' +  // Kangxi Radicals
  '぀-ゟ' +  // Hiragana
  '゠-ヺ' +  // Katakana
  'ー-ヿ' +  // Katakana Phonetic Extensions
  '㄀-ㄯ' +  // Bopomofo
  '㈀-㏿' +  // CJK Compatibility
  '㐀-䶿' +  // CJK Unified Ideographs Extension A
  '一-鿿' +  // CJK Unified Ideographs
  '豈-﫿'    // CJK Compatibility Ideographs
);

// 西文字符范围（字母 + 数字）
var LATIN = 'A-Za-zÀ-ɏ0-9';

// 预编译正则表达式，避免每次调用 addSpacing 都 new RegExp
var RE_CJK_LATIN = new RegExp('([' + CJK + '])([' + LATIN + '])', 'g');
var RE_LATIN_CJK = new RegExp('([' + LATIN + '])([' + CJK + '])', 'g');

// 在西文字符两侧添加空格 — 仅在紧邻 CJK 字符时
// 例: "CPE工单" → "CPE 工单", "数量5台" → "数量 5 台"
function addSpacing(text) {
  if (!text || typeof text !== 'string') return text;

  // CJK + 西文: 中间加空格
  text = text.replace(RE_CJK_LATIN, '$1 $2');
  // 西文 + CJK: 中间加空格
  text = text.replace(RE_LATIN_CJK, '$1 $2');

  return text;
}

/**
 * 对对象的指定字段进行自动间距处理
 * @param {Object} obj   - 数据对象
 * @param {Array}  keys  - 需要处理的字段名列表
 * @returns {Object} 处理后的新对象
 */
function spacingFields(obj, keys) {
  var result = {};
  for (var k in obj) {
    if (obj.hasOwnProperty(k)) {
      result[k] = keys.indexOf(k) !== -1 ? addSpacing(String(obj[k])) : obj[k];
    }
  }
  return result;
}

/**
 * 对数组中每个对象的指定字段进行自动间距处理
 * @param {Array}  list - 对象数组
 * @param {Array}  keys - 需要处理的字段名列表
 * @returns {Array} 处理后的新数组
 */
function spacingList(list, keys) {
  return list.map(function(item) {
    return spacingFields(item, keys);
  });
}

module.exports = {
  addSpacing: addSpacing,
  spacingFields: spacingFields,
  spacingList: spacingList
};
