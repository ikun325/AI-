/* Nuvia Agent · 会话与上下文管理层（A2）
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACSession
 *   Node    const session = require('./食安查-会话.js')
 *
 * 职责：让 Agent 的多轮对话有记忆 —— 刷新页面能续上、换商品不丢档案、
 *      追问轮次跨轮次累计（否则「最多 3 轮」这条约束没有意义）。
 *
 * 三条纪律：
 *   1. 只写本机，不上传、不共享。
 *   2. 换商品只清商品态，档案与已用轮次必须保留。
 *   3. 没有任何可用的存储介质时退回内存会话，功能不降级，只是不能续接。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACSession = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var KEY = 'sac.session.v1';
  var VERSION = 1;
  var DEFAULT_MAX_MESSAGES = 40;

  // 内存存储：没有 localStorage 时（Node、隐私模式）也能跑
  function memoryStorage() {
    var box = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(box, k) ? box[k] : null; },
      setItem: function (k, v) { box[k] = String(v); },
      removeItem: function (k) { delete box[k]; }
    };
  }

  function defaultStorage() {
    try {
      var g = (typeof globalThis !== 'undefined' ? globalThis : this);
      if (g && g.localStorage) {
        g.localStorage.setItem('sac_probe', '1');
        g.localStorage.removeItem('sac_probe');
        return g.localStorage;
      }
    } catch (e) { /* 隐私模式或禁用存储 */ }
    return memoryStorage();
  }

  function createSession(opts) {
    opts = opts || {};
    var storage = opts.storage || defaultStorage();
    var now = opts.now || function () { return Date.now(); };
    var maxMessages = opts.maxMessages || DEFAULT_MAX_MESSAGES;
    var seq = 0;

    function blank() {
      var t = now();
      return {
        version: VERSION,
        sessionId: 's_' + t.toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36),
        createdAt: t,
        updatedAt: t,
        messages: [],
        profile: { interests: [], clarify: {} },
        intake: null,
        product: null,
        gaps: { asked: [], round: 0 },
        channel: 'rule',
        turns: 0,
        toolCalls: []
      };
    }

    var state = null;

    function load() {
      if (state) return state;
      var raw = null;
      try { raw = storage.getItem(KEY); } catch (e) { raw = null; }
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.version === VERSION) {
            state = parsed;
            state.messages = state.messages || [];
            state.gaps = state.gaps || { asked: [], round: 0 };
            state.profile = state.profile || { interests: [], clarify: {} };
            state.profile.interests = (state.profile.interests || []).map(function (name) { return name === '乳糖不耐' ? '乳糖不耐受' : name; });
            return state;
          }
        } catch (e) { /* 数据损坏 → 重新开一局 */ }
      }
      state = blank();
      save();
      return state;
    }

    function save() {
      if (!state) return;
      state.updatedAt = now();
      try { storage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 配额满或被禁用 */ }
    }

    function patch(partial) {
      var s = load();
      Object.keys(partial || {}).forEach(function (k) { s[k] = partial[k]; });
      save();
      return s;
    }

    // 追加一条对话记录
    function pushMessage(msg) {
      var s = load();
      var item = {
        id: 'm' + (++seq) + '_' + now().toString(36),
        role: (msg && msg.role) || 'agent',
        text: (msg && msg.text) || '',
        kind: (msg && msg.kind) || 'text',
        at: now(),
        meta: (msg && msg.meta) || null
      };
      s.messages.push(item);
      while (s.messages.length > maxMessages) s.messages.shift();
      save();
      return item;
    }

    // 确认关注项（已细分的才算确认）
    function setProfile(profile) {
      var s = load();
      s.profile = {
        interests: (profile && profile.interests || []).slice(),
        clarify: Object.assign({}, (profile && profile.clarify) || {})
      };
      save();
      return s.profile;
    }

    // 换商品：只清商品态，档案与已用轮次保留
    function clearProduct() {
      var s = load();
      s.product = null;
      s.gaps = { asked: [], round: 0 };
      save();
      return s;
    }

    function setProduct(summary) {
      var s = load();
      s.product = summary || null;
      save();
      return s.product;
    }

    // 记录一次工具调用，供界面展示「Agent 调用了什么」
    function addToolCall(call) {
      var s = load();
      s.toolCalls.push(call);
      while (s.toolCalls.length > 60) s.toolCalls.shift();
      save();
      return call;
    }

    function reset() {
      state = blank();
      try { storage.removeItem(KEY); } catch (e) { /* 忽略 */ }
      save();
      return state;
    }

    function isEmpty() {
      var s = load();
      return !s.messages.length && !s.profile.interests.length && !s.product;
    }

    return {
      get: load,
      save: save,
      patch: patch,
      pushMessage: pushMessage,
      setProfile: setProfile,
      setProduct: setProduct,
      clearProduct: clearProduct,
      addToolCall: addToolCall,
      reset: reset,
      isEmpty: isEmpty,
      KEY: KEY,
      VERSION: VERSION
    };
  }

  return { createSession: createSession, SESSION_KEY: KEY };
});
