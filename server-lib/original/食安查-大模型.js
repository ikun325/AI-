/* Nuvia · 大模型适配层
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACLLM
 *   Node    const llm = require('./食安查-大模型.js')
 *
 * 定位：大模型是「翻译器」，不是「裁判」。
 *   它做两件事：
 *     1. 把自然语言翻译成引擎算得到的量（关注项）——必须过 8 项白名单校验
 *     2. 把结论改写成人话——只接受 headline 与 body，改等级一律丢弃
 *   它不做的事：不下风险等级、不写依据条款、不改结论。
 *
 * 降级链（任何一级失败自动降到下一级，界面如实标注当前级别）：
 *     云端（DeepSeek / 任意 OpenAI 兼容服务） → 本地（Ollama） → 不可用
 *
 * 隐私：privacyMode = 'strict' 时禁止一切云端请求，照片与文本都不出设备。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACLLM = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 预设：把「用哪家」变成选一个名字
  var PRESETS = {
    deepseek: {
      label: 'DeepSeek（云端 · 文本）',
      endpoint: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      supportsVision: false,
      note: 'DeepSeek 视觉模型已下线，不能读图片；可用于意图理解与措辞改写。'
    },
    'openai-compatible': {
      label: '任意 OpenAI 兼容服务',
      endpoint: '',
      model: '',
      supportsVision: true,
      note: '支持 image_url 的多模态服务可承担配料表识别。'
    },
    local: {
      label: '本地 Ollama',
      endpoint: 'http://127.0.0.1:11434',
      model: 'qwen2.5vl:7b',
      supportsVision: true,
      note: '完全离线，照片与文本不出设备；需要先 ollama pull 对应模型。'
    },
    none: { label: '不使用大模型', endpoint: '', model: '', supportsVision: false, note: '全部走确定性规则通道。' }
  };

  var DEFAULT_CONFIG = {
    enabled: false,
    provider: 'none',
    endpoint: '',
    apiKey: '',
    model: '',
    privacyMode: 'cloud-ok',   // 'cloud-ok' | 'strict'
    timeoutMs: 20000,
    localEnabled: false,        // 是否启用本地通道（未开启时不去戳 11434 端口）
    localEndpoint: 'http://127.0.0.1:11434',
    localModel: 'qwen2.5vl:7b'
  };

  // ---------- 配置 ----------
  function normalizeConfig(cfg) {
    var c = Object.assign({}, DEFAULT_CONFIG, cfg || {});
    var preset = PRESETS[c.provider] || PRESETS.none;
    if (!c.endpoint) c.endpoint = preset.endpoint;
    if (!c.model) c.model = preset.model;
    return c;
  }

  function presetOf(provider) { return PRESETS[provider] || PRESETS.none; }

  // ---------- 底层请求 ----------
  function fetchImpl(url, opts, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 20000) : null;
    var o = { method: 'POST', headers: opts.headers || {}, body: opts.body };
    if (ctrl) o.signal = ctrl.signal;
    return fetch(url, o).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) {
        var txt = (r.text && typeof r.text === 'function') ? r.text() : Promise.resolve('');
        return txt.then(function (t) { throw new Error('HTTP ' + r.status + ' ' + String(t).slice(0, 160)); });
      }
      return r;
    }).catch(function (e) {
      if (timer) clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('请求超时（' + (timeoutMs || 20000) + 'ms）');
      throw e;
    });
  }

  function openaiChat(cfg, messages, opts, doFetch) {
    opts = opts || {};
    var url = String(cfg.endpoint).replace(/\/+$/, '') + '/chat/completions';
    var headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
    var body = { model: cfg.model, messages: messages, temperature: opts.temperature == null ? 0.2 : opts.temperature };
    if (/glm-4\.[56]/i.test(String(cfg.model || ''))) body.thinking = { type: 'disabled' };
    if (/^qwen3\.8-(?:flash|max)(?:-|$)/i.test(cfg.model || '') &&
        /\.aliyuncs\.com$/.test(new URL(url).hostname)) {
      body.enable_thinking = false;
    }
    if (opts.json) body.response_format = { type: 'json_object' };
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    return (doFetch || fetchImpl)(url, { headers: headers, body: JSON.stringify(body) }, cfg.timeoutMs)
      .then(function (r) { return r.json(); }).then(function (j) {
      var text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!text) throw new Error('返回内容为空');
      return String(text);
    });
  }

  function ollamaChat(cfg, messages, opts, doFetch) {
    opts = opts || {};
    var url = String(cfg.localEndpoint).replace(/\/+$/, '') + '/api/chat';
    var body = {
      model: cfg.localModel,
      messages: messages,
      stream: false,
      format: opts.json ? 'json' : undefined,
      options: { temperature: opts.temperature == null ? 0.2 : opts.temperature }
    };
    return (doFetch || fetchImpl)(url, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, cfg.timeoutMs)
      .then(function (r) { return r.json(); }).then(function (j) {
        var text = j && j.message && j.message.content;
        if (!text) throw new Error('本地模型返回为空');
        return String(text);
      });
  }

  // ---------- 主客户端 ----------
  function createModelClient(opts) {
    opts = opts || {};
    var cfg = normalizeConfig(opts.config);
    var fetchFn = opts.fetch || function (u, o, t) { return fetchImpl(u, o, t); };

    function levels() {
      // 降级链：云端 → 本地 → 不可用
      var out = [];
      if (cfg.enabled && cfg.provider !== 'none' && cfg.provider !== 'local') {
        if (!(cfg.privacyMode === 'strict')) out.push({ kind: 'cloud', label: presetOf(cfg.provider).label });
      }
      if (cfg.enabled && cfg.localEnabled && cfg.localEndpoint) {
        out.push({ kind: 'local', label: '本地模型（' + (cfg.localModel || 'Ollama') + '）' });
      }
      return out;
    }

    // 明确指定走哪一级，避免重试时又回到云端
    function chatOnce(messages, o, level) {
      if (level === 'cloud') {
        return openaiChat(cfg, messages, o, fetchFn).then(function (t) { return { text: t, channel: 'cloud' }; });
      }
      return ollamaChat(cfg, messages, o, fetchFn).then(function (t) { return { text: t, channel: 'local' }; });
    }

    // 依次尝试降级链上的每一级
    function chat(messages, o) {
      o = o || {};
      var ls = levels();
      if (!ls.length) return Promise.resolve({ ok: false, error: '未启用大模型或无可用通道' });
      var errs = [];
      var i = 0;
      function step() {
        if (i >= ls.length) {
          // 每一级的失败原因都要保留：只报最后一个会把真正的错误盖掉
          return Promise.resolve({
            ok: false,
            error: errs.length ? errs.map(function (x) { return x.label + '：' + x.msg; }).join('；') : '全部通道不可用',
            errors: errs.map(function (x) { return { level: x.kind, label: x.label, message: x.msg }; })
          });
        }
        var lv = ls[i++];
        var t0 = Date.now();
        return chatOnce(messages, o, lv.kind).then(function (r) {
          return {
            ok: true, text: r.text, channel: r.channel, provider: lv.label,
            ms: Date.now() - t0, model: r.channel === 'local' ? cfg.localModel : cfg.model
          };
        }).catch(function (e) {
          errs.push({ kind: lv.kind, label: lv.label, msg: (e && e.message) ? e.message : '未知错误' });
          return step();
        });
      }
      return step();
    }

    // ---------- 1. 意图理解：自然语言 → 关注项（必须过白名单） ----------
    var ALLOWED_NAMES = null;   // 由 configure 注入规则库关注项名单

    function setAllowedInterests(names) { ALLOWED_NAMES = (names || []).slice(); }

    function buildIntentPrompt(text) {
      var allowed = (ALLOWED_NAMES || []).join('、');
      return [
        '你是食品配料风险评估系统的意图解析器。把用户这句话翻译成系统里的关注项。',
        '',
        '系统只认这几个关注项，不允许发明新的：' + allowed,
        '',
        '规则：',
        '1. 只输出 JSON，格式为 {"interests":["名称"],"clarify":{"lactose":"intolerance|allergy"},"reason":"一句话依据"}',
        '2. 名称必须逐字取自上面的清单；没有对应项就返回空数组。',
        '3. clarify 只有在用户明确指向乳糖不耐受(intolerance)或牛奶蛋白过敏(allergy)时才填，否则留空对象。',
        '4. 不要输出任何标准编号、风险等级或结论。只做翻译。',
        '',
        '用户句子：' + text
      ].join('\n');
    }

    function parseJSONLoose(t) {
      if (!t) return null;
      var s = String(t).trim();
      var m = s.match(/\{[\s\S]*\}/);
      if (m) s = m[0];
      try { return JSON.parse(s); } catch (e) { return null; }
    }

    function recognizeIntent(text) {
      return chat([{ role: 'user', content: buildIntentPrompt(text) }], { json: true, temperature: 0, maxTokens: 400 })
        .then(function (r) {
          if (!r.ok) return { ok: false, error: r.error };
          var j = parseJSONLoose(r.text);
          if (!j) return { ok: false, error: '模型返回不是合法 JSON' };
          // 闸门：只保留白名单内的关注项
          var names = [];
          (j.interests || []).forEach(function (n) {
            if (ALLOWED_NAMES && ALLOWED_NAMES.indexOf(n) >= 0 && names.indexOf(n) < 0) names.push(n);
          });
          var clarify = {};
          if (j.clarify && (j.clarify.lactose === 'intolerance' || j.clarify.lactose === 'allergy')) {
            // 细分值必须与所选关注项自洽
            var namesHas = names.indexOf(j.clarify.lactose === 'allergy' ? '牛奶蛋白过敏' : '乳糖不耐受') >= 0;
            if (namesHas) clarify.lactose = j.clarify.lactose;
          }
          return {
            ok: true, interests: names, clarify: clarify,
            reason: String(j.reason || '').slice(0, 120),
            channel: r.channel, provider: r.provider, ms: r.ms, model: r.model
          };
        });
    }

    // ---------- 2. 措辞改写：只接受 headline 与 body ----------
    function rephrase(conclusion) {
      var lines = [
        '把下面这份食品配料风险评估结论改写得更像人话、更简洁，但一条信息都不能丢、一条都不能加。',
        '严格约束：',
        '1. 只输出 JSON：{"headline":"一句话结论","body":"两三句说明"}',
        '2. 不要改变风险等级，不要新增或删除任何依据条款与成分',
        '3. 不要给出建议之外的新判断，不要使用「安全」「无害」这类绝对表述',
        '',
        '原结论标题：' + (conclusion.verdict ? conclusion.verdict.title : ''),
        '原结论说明：' + (conclusion.verdict ? conclusion.verdict.summary : ''),
        '关注项：' + (conclusion.interests || []).join('、'),
        '依据条数：' + (conclusion.reasons || []).length
      ].join('\n');
      return chat([{ role: 'user', content: lines }], { json: true, temperature: 0.3, maxTokens: 500 })
        .then(function (r) {
          if (!r.ok) return { ok: false, error: r.error };
          var j = parseJSONLoose(r.text);
          if (!j || !j.headline) return { ok: false, error: '模型返回不是合法 JSON' };
          return { ok: true, headline: String(j.headline).slice(0, 120), body: String(j.body || '').slice(0, 600), channel: r.channel, provider: r.provider };
        });
    }

    // ---------- 3. 配料表图片识别（仅多模态通道可用） ----------
    function recognizeIngredients(dataUrl, hint) {
      var provider = presetOf(cfg.provider);
      if (!provider.supportsVision) {
        return Promise.resolve({ ok: false, error: '当前通道不支持图片识别（' + provider.label + '）' });
      }
      var msg = {
        role: 'user',
        content: [
          { type: 'text', text: '读出这张食品包装照片上的配料表。' + (hint ? ('注意：' + hint) : '') +
            '\n要求：1) 只输出配料名称，按包装上的原始顺序，用中文逗号分隔；2) 不要输出任何解释、标准编号或含量；3) 括号内的复合配料保留括号；4) 看不清的成分直接跳过。' },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      };
      return chat([msg], { temperature: 0, maxTokens: 500 }).then(function (r) {
        if (!r.ok) return { ok: false, error: r.error };
        var text = String(r.text || '').replace(/[。\n]/g, ',');
        var items = text.split(/[,，、;；]/).map(function (x) { return x.trim(); })
          .filter(function (x) { return x && x.length <= 24; }).slice(0, 60);
        return { ok: true, ingredients: items, raw: String(r.text || '').slice(0, 500), channel: r.channel, provider: r.provider };
      });
    }

    // ---------- 4. 连通性探测 ----------
    function probe() {
      var ls = levels();
      if (!ls.length) return Promise.resolve({ ok: false, error: '未启用' });
      var t0 = Date.now();
      return chat([{ role: 'user', content: '回复两个字：就绪' }], { maxTokens: 12, temperature: 0 })
        .then(function (r) {
          return { ok: r.ok, channel: r.channel, provider: r.provider, model: r.model, ms: Date.now() - t0, error: r.error };
        });
    }

    return {
      chat: chat,
      recognizeIntent: recognizeIntent,
      rephrase: rephrase,
      recognizeIngredients: recognizeIngredients,
      probe: probe,
      setAllowedInterests: setAllowedInterests,
      getConfig: function () { return Object.assign({}, cfg); },
      setConfig: function (c) { cfg = normalizeConfig(c); return cfg; },
      describe: function () {
        var p = presetOf(cfg.provider);
        return {
          provider: cfg.provider, label: p.label, model: cfg.model || p.model,
          supportsVision: p.supportsVision, note: p.note,
          levels: levels().map(function (l) { return l.label; }),
          privacyMode: cfg.privacyMode
        };
      },
      PRESETS: PRESETS,
      DEFAULT_CONFIG: DEFAULT_CONFIG
    };
  }

  return {
    createModelClient: createModelClient,
    PRESETS: PRESETS,
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    normalizeConfig: normalizeConfig,
    presetOf: presetOf
  };
});
