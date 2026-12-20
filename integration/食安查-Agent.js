/* Nuvia Agent · 意图理解层 v1.1
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACAgent
 *   Node    const agent = require('./食安查-Agent.js')
 *
 * 职责边界（对应《Agent 能力规格》A1）：
 *   1. 把自然语言翻译成引擎能算的量：关注项 + 关注项细分 + 摄入量。
 *   2. 不做任何风险判断、不生成任何依据 —— 结论仍然只由规则引擎产出。
 *
 * 四条设计红线：
 *   A. 只映射到规则库里已存在的 8 个关注项，不发明新关注项。
 *   B. 「话题」不等于「关注」—— 只有自述或叠加个人语境时才算个人关注。
 *   C. 「这不是我的情况」要能识别（否定、他人状况），不硬套到用户档案上。
 *   D. 同一类别内多次命中只取最高档，不做累加，避免「牛奶 + 奶」把话题型抬成关注项。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACAgent = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ==================================================================
  // 1. 关注项映射表
  //
  // self  自述型：用户直接陈述自身状况，无需任何语境标记即可判定
  // weak  弱自述：需要叠加语境（SELF_CONTEXT_RE）才判定为个人关注
  // topic 话题型：只在谈论该成分；必须叠加个人语境标记（PERSONAL_RE）才算关注
  //
  // 顺序即优先级，输出顺序固定，保证同样输入永远同样输出。
  // ==================================================================
  var INTEREST_MAP = [
    {
      id: 'I-01', name: '乳糖不耐受', group: '乳制品',
      clarifyKey: 'lactose', clarifyValue: 'intolerance',
      self: ['乳糖不耐', '乳糖不耐受', '乳糖消化不良', '喝牛奶拉肚子', '喝奶拉肚子',
             '喝奶胀气', '喝牛奶肚子疼', '喝牛奶会拉肚子', '喝奶会拉肚子',
             '喝牛奶会肚子疼', 'lactose intolerance'],
      weak: ['消化不了牛奶', '喝不了牛奶', '一喝奶就不舒服'],
      topic: ['乳糖', '牛奶', '奶制品', '乳制品', '奶']
    },
    {
      id: 'I-02', name: '牛奶蛋白过敏', group: '乳制品',
      clarifyKey: 'lactose', clarifyValue: 'allergy',
      self: ['牛奶蛋白过敏', '牛奶过敏', '乳蛋白过敏', '牛蛋白过敏', '对奶过敏',
             '奶制品过敏', '牛奶过敏原', 'milk allergy'],
      weak: [],
      topic: ['牛奶', '乳蛋白', '乳制品', '奶']
    },
    {
      id: 'I-03', name: '控糖', group: '代谢',
      self: ['控糖', '控血糖', '血糖', '糖尿病', '糖尿病人', '戒糖', '不吃糖',
             '不能吃糖', '不能吃甜', '胰岛素', 'insulin', '糖耐量异常', '糖耐量偏低'],
      weak: ['减糖', '少糖'],
      topic: ['添加糖', '蔗糖', '果葡糖浆', '糖浆', '含糖', '糖分', '碳水', '甜味剂', '糖']
    },
    {
      id: 'I-04', name: '坚果过敏', group: '坚果',
      self: ['坚果过敏', '花生过敏', '开心果过敏', '腰果过敏', '坚果不耐受', '花生不耐受'],
      weak: [],
      topic: ['坚果', '花生', '杏仁', '腰果', '榛子', '开心果', '核桃']
    },
    {
      id: 'I-05', name: '麸质', group: '麸质',
      self: ['乳糜泻', '麸质不耐受', '麸质过敏', '小麦过敏', '面筋过敏', 'celiac', '乳糜泻病'],
      weak: ['吃小麦就难受', '吃了小麦就难受', '小麦不耐受'],
      topic: ['麸质', '面筋', '小麦', '大麦', '黑麦', 'gluten']
    },
    {
      id: 'I-06', name: '鸡蛋过敏', group: '蛋类',
      self: ['鸡蛋过敏', '蛋过敏', '蛋类过敏', '鸡蛋不耐受'],
      weak: [],
      topic: ['鸡蛋', '蛋清', '蛋黄', '蛋类', '卵磷脂']
    },
    {
      id: 'I-07', name: '孕期', group: '特殊人群',
      self: ['怀孕', '孕期', '孕妇', '备孕', '哺乳期', '哺乳', '妊娠'],
      weak: [],
      topic: ['孕期']
    },
    {
      id: 'I-08', name: '控钠', group: '代谢',
      self: ['控钠', '控盐', '血压', '高血压', '降压', '低钠饮食', '低盐饮食', '不能吃盐'],
      weak: ['减盐', '少盐'],
      topic: ['钠', '盐', '食盐', '盐分', '亚硝酸钠']
    }
  ];

  // 歧义短语：同一个词在食品领域有两个互斥含义，必须问而不是替用户假设
  var AMBIGUOUS = [
    {
      phrase: '蛋白过敏',
      candidates: ['I-02', 'I-06'],
      fallback: 'I-02',
      reason: '「蛋白过敏」既可能指牛奶蛋白过敏，也可能指鸡蛋过敏，两者处理方式完全相反'
    }
  ];

  // 列表式过敏：「我对鸡蛋和坚果都过敏」—— 需要把列表拆开逐个映射
  var ALLERGEN_TOKENS = [
    { id: 'I-02', tokens: ['牛奶', '奶', '乳制品', '乳蛋白', '乳品', '奶制品'] },
    { id: 'I-06', tokens: ['鸡蛋', '蛋', '蛋类', '蛋黄', '蛋清'] },
    { id: 'I-04', tokens: ['坚果', '花生', '杏仁', '腰果', '核桃', '开心果', '榛子'] },
    { id: 'I-05', tokens: ['小麦', '麸质', '面筋'] }
  ];

  // 目标映射：用户的目标往往不是引擎的输入，必须翻译成引擎算得到的量。
  // interests 为空是刻意的 —— 不可算的目标宁可明说边界，也不硬套关注项。
  var GOAL_MAP = [
    {
      id: 'fatloss', label: '减脂 / 控制体重',
      self: ['减肥', '减脂', '瘦下来', '想瘦', '要瘦', '减重', '控制体重', '体重管理', '减体重'],
      interests: ['控糖', '控钠'], offer: [], needsIntake: true, notes: []
    },
    {
      id: 'fitness', label: '健身 / 增肌',
      self: ['健身', '增肌', '运动', '撸铁', '健美', '备赛', '力量训练', '增重'],
      interests: [], offer: ['控糖', '控钠'], needsIntake: true,
      notes: ['增肌相关的蛋白质与热量估算未纳入本系统判定范围，本系统只输出成分风险结论。']
    }
  ];

  // 互斥关注项组：同组内一个成员被自述时，另一个成员的话题型提及不作数
  // 例：「我对牛奶蛋白过敏」不该同时冒出「乳糖不耐受」这个话题
  var EXCLUSIVE_GROUPS = ['乳制品'];

  // 「乳糖」「葡萄糖」这类整体出现时，不应把它拆出一个「糖」的关注意图
  var COMPOUND_GUARD = ['乳糖', '葡萄糖', '果糖', '麦芽糖', '半乳糖', '低聚糖', '海藻糖', '三糖', '双糖'];

  // ==================================================================
  // 2. 语境判定
  // ==================================================================
  var PERSONAL_RE = /(我|本人|俺|咱|自个儿|我自己)/;
  var SELF_CONTEXT_RE = /(我|本人|俺|咱|忌|吃不了|不能吃|不敢吃|不吃|不喝|不能喝|想控|要控|控制|需要|打算|准备|最近|每次|一直|特别|严重|能吃|可以吃|能喝|可以喝|适合我)/;
  var KIN_RE = /(妈|爸|老婆|老公|儿子|女儿|家人|孩子|宝宝|朋友|同事|父母|长辈|男朋友|女朋友)/;

  function findAll(hay, needle) {
    var out = [], i = 0;
    if (!needle) return out;
    while (i <= hay.length) {
      var k = hay.indexOf(needle, i);
      if (k < 0) break;
      out.push(k);
      i = k + needle.length;
    }
    return out;
  }

  // 否定前置：命中短语前 5 个字符里出现「不 / 没 / 无 / 非」→ 该短语被否定
  function negatedBefore(text, idx) {
    var head = text.slice(Math.max(0, idx - 5), idx);
    return /[不没无非]/.test(head);
  }

  // 否定后置：「我血压不高」—— 短语后面跟着否定词，同样不算个人关注
  function negatedAfter(text, endIdx) {
    var tail = text.slice(endIdx, endIdx + 4);
    return /^(不高|正常|没问题|没事|没有|还好|倒还好)/.test(tail);
  }

  // 复合词保护：「乳糖」中的「糖」不应被当成控糖话题
  function inCompound(text, idx, len) {
    var frag = text.slice(Math.max(0, idx - 1), idx + len);
    return COMPOUND_GUARD.indexOf(frag) >= 0;
  }

  // 亲属称谓：「我老婆」里的「我」属于亲属短语，不能算作用户本人的语境
  function kinshipOnly(text) {
    var k = KIN_RE.exec(text);
    if (!k) return false;
    // 找出所有第一人称标记，判断是否全部都黏在亲属称谓前面
    var markers = findAll(text, '我');
    if (!markers.length) return true;
    for (var i = 0; i < markers.length; i++) {
      var after = text.slice(markers[i] + 1, markers[i] + 4);
      if (!KIN_RE.test(after)) return false;   // 存在独立的「我」→ 本人语境成立
    }
    return true;
  }

  function splitClauses(text) {
    var src = String(text == null ? '' : text);
    var out = [], pos = 0;
    src.split(/([，,。.；;！!？?、\n\r]+)/).forEach(function (part) {
      if (/^[，,。.；;！!？?、\n\r]+$/.test(part)) { pos += part.length; return; }
      var t = part.trim();
      if (t) out.push({ text: t, start: src.indexOf(t, pos) });
      pos += part.length;
    });
    return out;
  }

  function byId(id) {
    for (var i = 0; i < INTEREST_MAP.length; i++) if (INTEREST_MAP[i].id === id) return INTEREST_MAP[i];
    return null;
  }
  function byName(name) {
    for (var i = 0; i < INTEREST_MAP.length; i++) if (INTEREST_MAP[i].name === name) return INTEREST_MAP[i];
    return null;
  }

  function knownFoodInterest(name) {
    if (byName(name)) return true;
    var known = ['糖', '盐', '奶', '蛋', '小麦', '麸质', '乳制品', '乳蛋白'];
    if (known.indexOf(name) >= 0) return true;
    for (var i = 0; i < ALLERGEN_TOKENS.length; i++) {
      if (ALLERGEN_TOKENS[i].tokens.indexOf(name) >= 0) return true;
    }
    return false;
  }

  function extractCustomInterests(text, clauses) {
    var out = [], seen = {};
    var patterns = [
      /(?:不能吃|吃不了|不敢吃|不能喝|喝不了|忌口|不吃|不喝)\s*([\u4e00-\u9fffA-Za-z]{1,8})/g,
      /(?:对)\s*([\u4e00-\u9fffA-Za-z]{1,8})\s*(?:过敏|不耐受)/g,
      /([\u4e00-\u9fffA-Za-z]{1,8})\s*(?:过敏|不耐受)/g
    ];
    clauses.forEach(function (cl) {
      var body = cl.text;
      if (kinshipOnly(body)) return;
      if (!PERSONAL_RE.test(body) && !SELF_CONTEXT_RE.test(body)) return;
      var hasKnownStrong = INTEREST_MAP.some(function (rule) {
        return (rule.self || []).concat(rule.weak || []).some(function (p) {
          return body.indexOf(p) >= 0;
        });
      });
      var hasAmbiguous = AMBIGUOUS.some(function (a) { return body.indexOf(a.phrase) >= 0; });
      var hasKnownAllergenList = body.indexOf('过敏') >= 0 && ALLERGEN_TOKENS.some(function (g) {
        return g.tokens.some(function (tok) { return body.indexOf(tok) >= 0; });
      });
      if (hasKnownStrong || hasAmbiguous || hasKnownAllergenList) return;
      patterns.forEach(function (re) {
        re.lastIndex = 0;
        var m;
        while ((m = re.exec(body))) {
          var name = String(m[1] || '').replace(/[我本人俺咱]/g, '').trim();
          if (!name || name.length > 8) continue;
          if (knownFoodInterest(name)) continue;
          if (seen[name]) continue;
          seen[name] = true;
          out.push({
            id: 'custom:' + name,
            name: name,
            group: '自定义',
            score: 3,
            via: '你明确忌口的「' + name + '」'
          });
        }
      });
    });
    return out;
  }

  // ==================================================================
  // 3. 主解析
  // ==================================================================
  function parseIntent(text) {
    var raw = String(text == null ? '' : text);
    var clauses = splitClauses(raw);

    var hit = {};      // id -> {self, weak, topic, via}
    var negated = {};  // id -> true
    var others = {};   // id -> true
    var selfSpans = []; // [{start, end}] 已由自述型短语覆盖的区间

    // 每个分句先在 local 里独立判定，再做互斥组抑制，最后合并进全局
    function markInto(map, id, kind, via) {
      if (!map[id]) map[id] = { self: false, weak: false, topic: false, via: '' };
      map[id][kind] = true;
      if (!map[id].via) map[id].via = via;
    }
    function mark(id, kind, via) { markInto(hit, id, kind, via); }

    clauses.forEach(function (cl) {
      var body = cl.text;
      var hasPersonal = PERSONAL_RE.test(body) && !kinshipOnly(body);
      var hasSelfCtx = SELF_CONTEXT_RE.test(body) && !kinshipOnly(body);
      var thirdPerson = kinshipOnly(body);
      var local = {};

      INTEREST_MAP.forEach(function (rule) {
        (rule.self || []).forEach(function (p) {
          findAll(body, p).forEach(function (idx) {
            if (negatedBefore(body, idx) || negatedAfter(body, idx + p.length)) { negated[rule.id] = true; return; }
            if (thirdPerson) { others[rule.id] = true; return; }
            markInto(local, rule.id, 'self', p);
            selfSpans.push({ start: cl.start + idx, end: cl.start + idx + p.length });
          });
        });
        (rule.weak || []).forEach(function (p) {
          findAll(body, p).forEach(function (idx) {
            if (negatedBefore(body, idx) || negatedAfter(body, idx + p.length)) { negated[rule.id] = true; return; }
            if (thirdPerson) { others[rule.id] = true; return; }
            if (hasSelfCtx) markInto(local, rule.id, 'weak', p);
            else markInto(local, rule.id, 'topic', p);
          });
        });
        (rule.topic || []).forEach(function (p) {
          findAll(body, p).forEach(function (idx) {
            if (inCompound(body, idx, p.length)) return;
            if (negatedBefore(body, idx) || negatedAfter(body, idx + p.length)) { negated[rule.id] = true; return; }
            if (thirdPerson) { others[rule.id] = true; return; }
            markInto(local, rule.id, 'topic', p);
          });
        });
      });

      // 列表式过敏：「我对鸡蛋和坚果都过敏」
      expandAllergenList(body, cl.start).forEach(function (x) {
        if (thirdPerson) { others[x.id] = true; return; }
        markInto(local, x.id, 'self', x.token);
      });

      // 互斥组抑制：同组内已有强自述时，另一成员的话题型命中不作数
      EXCLUSIVE_GROUPS.forEach(function (g) {
        var members = INTEREST_MAP.filter(function (r) { return r.group === g; });
        var strong = members.some(function (r) {
          return local[r.id] && (local[r.id].self || local[r.id].weak);
        });
        if (!strong) return;
        members.forEach(function (r) {
          if (local[r.id] && !local[r.id].self && !local[r.id].weak) delete local[r.id];
        });
      });

      Object.keys(local).forEach(function (id) {
        var h = local[id];
        if (!hit[id]) hit[id] = { self: false, weak: false, topic: false, via: '' };
        if (h.self) hit[id].self = true;
        if (h.weak) hit[id].weak = true;
        if (h.topic) hit[id].topic = true;
        if (!hit[id].via) hit[id].via = h.via;
      });
    });

    // --- 歧义短语：命中即登记，并按更保守的一方兜底 ---
    var ambiguity = null;
    AMBIGUOUS.forEach(function (a) {
      var hitIdx = findAll(raw, a.phrase).filter(function (idx) {
        if (negatedBefore(raw, idx) || negatedAfter(raw, idx + a.phrase.length)) return false;
        // 已被更长的自述型短语覆盖时不重复登记（如「牛奶蛋白过敏」不是「蛋白过敏」）
        for (var s = 0; s < selfSpans.length; s++) {
          if (selfSpans[s].start <= idx && selfSpans[s].end >= idx + a.phrase.length) return false;
        }
        return true;
      });
      if (!hitIdx.length) return;
      ambiguity = {
        type: 'interest',
        phrase: a.phrase,
        candidates: a.candidates.map(function (id) { return byId(id).name; }),
        fallback: byId(a.fallback).name,
        reason: a.reason
      };
      mark(a.fallback, 'self', a.phrase);
    });

    // --- 目标 ---
    var goals = [];
    GOAL_MAP.forEach(function (g) {
      var found = false;
      clauses.forEach(function (cl) {
        if (found) return;
        if (kinshipOnly(cl.text)) return;
        if (!SELF_CONTEXT_RE.test(cl.text)) return;
        (g.self || []).forEach(function (p) {
          findAll(cl.text, p).forEach(function (idx) {
            if (negatedBefore(cl.text, idx) || negatedAfter(cl.text, idx + p.length)) return;
            found = true;
          });
        });
      });
      if (!found) return;
      goals.push({
        id: g.id, label: g.label,
        interests: g.interests, offer: g.offer,
        needsIntake: g.needsIntake, notes: g.notes
      });
      (g.interests || []).forEach(function (nm) {
        var r = byName(nm);
        if (r) mark(r.id, 'self', g.label);
      });
    });

    // --- 收敛成关注项：同一类别内只取最高档，不累加 ---
    var interests = [];
    INTEREST_MAP.forEach(function (rule) {
      var h = hit[rule.id];
      if (!h) return;
      var score = h.self ? 3 : (h.weak ? 2 : (h.topic ? 1 : 0));
      if (score >= 2) {
        interests.push({ id: rule.id, name: rule.name, group: rule.group, score: score, via: h.via });
      }
    });
    interests = interests.concat(extractCustomInterests(raw, clauses));

    // --- 乳制品组冲突：同一组里乳糖不耐受与牛奶蛋白过敏互斥 ---
    var names = interests.map(function (x) { return x.name; });
    var hasIntolerance = names.indexOf('乳糖不耐受') >= 0;
    var hasAllergy = names.indexOf('牛奶蛋白过敏') >= 0;
    var clarify = {};
    if (hasAllergy) clarify.lactose = 'allergy';
    else if (hasIntolerance) clarify.lactose = 'intolerance';
    var conflicts = [];
    if (hasIntolerance && hasAllergy) {
      conflicts.push({
        type: 'interest',
        items: ['乳糖不耐受', '牛奶蛋白过敏'],
        detail: '同时出现乳糖不耐受与牛奶蛋白过敏，两者处理方式相反，需要确认以哪一项为准'
      });
    }

    // --- 摄入量 ---
    var intake = parseIntake(raw);
    var notes = [];
    goals.forEach(function (g) { (g.notes || []).forEach(function (n) { notes.push(n); }); });
    if (intake.needsGrams) {
      notes.push('识别到「' + intake.raw + '」，但缺少克数，摄入量折算需要补一个重量。');
    }

    var interestIds = interests.map(function (x) { return x.id; });
    function namesOf(map) {
      var out = [];
      Object.keys(map).forEach(function (id) {
        if (interestIds.indexOf(id) >= 0) return;
        out.push(byId(id).name);
      });
      return out;
    }
    var topicNames = namesOf(hitTopicOnly());
    var negatedNames = namesOf(negated);
    var othersNames = namesOf(others);

    function hitTopicOnly() {
      var m = {};
      Object.keys(hit).forEach(function (id) {
        var h = hit[id];
        if (!h.self && !h.weak && h.topic) m[id] = true;
      });
      return m;
    }

    var offered = {};
    goals.forEach(function (g) { (g.offer || []).forEach(function (nm) { offered[nm] = true; }); });

    var confidence = interests.length ? 0.9 : (topicNames.length ? 0.4 : 0);

    return {
      raw: raw,
      clauses: clauses.map(function (c) { return c.text; }),
      interests: interests,
      clarify: clarify,
      goals: goals,
      offered: Object.keys(offered),
      topics: topicNames,
      negated: negatedNames,
      aboutOthers: othersNames,
      ambiguity: ambiguity,
      conflicts: conflicts,
      intake: intake,
      notes: notes,
      confidence: confidence
    };
  }

  // 列表式过敏拆分：「对鸡蛋和坚果都过敏」
  function expandAllergenList(body, offset) {
    var out = [], idx = body.indexOf('过敏');
    while (idx >= 0) {
      var head = body.slice(Math.max(0, idx - 16), idx);
      head = head.replace(/(还有|也是|又是|以及|又|还|都|也|和|跟|与|、|\s)+$/g, '');
      head = head.replace(/[，,。.；;！!？?]$/g, '');
      head.split(/[和跟与、&]/).forEach(function (tok) {
        var t = tok.replace(/^[对是有我]*/, '').trim();
        if (!t) return;
        for (var i = 0; i < ALLERGEN_TOKENS.length; i++) {
          if (ALLERGEN_TOKENS[i].tokens.indexOf(t) >= 0) {
            out.push({ id: ALLERGEN_TOKENS[i].id, token: t });
            break;
          }
        }
      });
      idx = body.indexOf('过敏', idx + 2);
    }
    return out;
  }

  // ==================================================================
  // 4. 摄入量解析
  //
  // 输出契约（与规则引擎 profile.intake 对齐）：
  //   { mode:'grams',  value: 25 }        一次吃 25 g
  //   { mode:'package', value: 0.5 }      一次吃半包
  //   { mode:'unknown', needsGrams:true } 一次吃 3 片（缺克数）
  // ==================================================================
  var CN_NUM = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10, '半': 0.5 };

  function numOf(s) {
    if (s == null) return null;
    if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    if (Object.prototype.hasOwnProperty.call(CN_NUM, s)) return CN_NUM[s];
    return null;
  }

  // String.match 带 g 标志时只返回整段匹配、不返回捕获组，这里统一用 exec
  function firstMatch(re, str) {
    var m = re.exec(str);
    return m ? { match: m[0], g1: m[1], g2: m[2], index: m.index } : null;
  }

  function parseIntake(text) {
    var t = String(text == null ? '' : text);
    var out = { mode: 'unknown', value: null, unit: null, raw: null, needsGrams: false, packageSize: null, fraction: null };
    if (!t) return out;

    var COUNT_UNITS = '片|块|根|袋|包|瓶|盒|罐|支|个|枚|颗|勺|口|条|只|份|杯';
    var WEIGHT_UNITS = 'kg|千克|ml|毫升|升|g|克|l';

    // 每包片数：先把「一包 12 片」这类包装说明摘掉，避免被当成一次食用量
    var perM = firstMatch(
      new RegExp('(?:一包|一盒|一袋|每包|每盒|每袋)\\s*(?:有|装|共|一共)?\\s*(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十])\\s*(' + COUNT_UNITS + ')'),
      t
    );
    var perCount = null, perUnit = null, work = t;
    if (perM) {
      perCount = numOf(perM.g1);
      perUnit = perM.g2;
      work = work.replace(perM.match, ' ');
    }

    // 1) 克数
    var gM = firstMatch(new RegExp('(\\d+(?:\\.\\d+)?)\\s*(' + WEIGHT_UNITS + ')', 'i'), work);
    if (gM) {
      var gVal = parseFloat(gM.g1);
      var headStart = Math.max(0, gM.index - 3);
      var head = work.slice(headStart, gM.index);
      var hk = /包|盒|袋|瓶|罐/.exec(head);
      if (hk) {
        // 「一盒 25 克」是包装规格，不是这一次吃多少 —— 整段摘掉再继续往下判断
        out.packageSize = { value: gVal, unit: gM.g2 };
        var sizeStart = headStart + hk.index;
        work = work.slice(0, sizeStart) + ' ' + work.slice(gM.index + gM.match.length);
      } else {
        out.mode = 'grams';
        out.value = gVal;
        out.unit = gM.g2;
        out.raw = gM.match;
        return out;
      }
    }

    // 2) 份数：半包 / 三分之一包 / 两包
    var fM = firstMatch(new RegExp('(半|[一二三四五六七八九十\\d]+分之[一二三四五六七八九十\\d]+|\\d+(?:\\.\\d+)?)\\s*(包|盒|袋|瓶|罐|份)'), work);
    if (fM) {
      var token = fM.g1;
      var frac = null;
      if (token === '半') frac = 0.5;
      else if (/分之/.test(token)) {
        var parts = token.split('分之');
        var den = numOf(parts[1]);
        frac = den ? (numOf(parts[0]) / den) : null;
      } else frac = numOf(token);
      if (frac != null) {
        out.mode = 'package';
        out.value = frac;
        out.unit = fM.g2;
        out.raw = fM.match;
        out.fraction = frac;
        return out;
      }
    }

    // 3) 整包
    var allM = firstMatch(/(整包|整盒|整袋|一整包|一整盒|都吃光|全吃完|全部吃完|一口气)/, work);
    if (allM) {
      out.mode = 'package';
      out.value = 1;
      out.unit = '包';
      out.raw = '整份';
      return out;
    }

    // 4) 片数 / 个数
    var cM = firstMatch(new RegExp('(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十])\\s*(' + COUNT_UNITS + ')'), work);
    if (cM) {
      var val = numOf(cM.g1);
      var unit = cM.g2;
      out.raw = cM.match;
      out.unit = unit;
      if ((unit === '包' || unit === '盒' || unit === '袋' || unit === '瓶' || unit === '罐') && val === 1) {
        out.mode = 'package';
        out.value = 1;
        return out;
      }
      if (perCount && perUnit && perUnit === unit && val != null) {
        out.mode = 'package';
        out.value = Math.round((val / perCount) * 1000) / 1000;
        out.fraction = out.value;
        return out;
      }
      out.mode = 'unknown';
      out.value = val;
      out.needsGrams = true;
      return out;
    }

    return out;
  }

  // ==================================================================
  // 5. 生成引擎档案（唯一的出口形状）
  // ==================================================================
  function buildProfile(intent) {
    var profile = {
      interests: (intent.interests || []).map(function (x) { return x.name; }),
      clarify: intent.clarify || {}
    };
    if (intent.intake && intent.intake.mode === 'grams' && intent.intake.value > 0) {
      profile.intake = { mode: 'grams', value: intent.intake.value };
    } else if (intent.intake && intent.intake.mode === 'package' && intent.intake.value != null) {
      profile.intake = { mode: 'package', value: intent.intake.value };
    }
    return profile;
  }

  // ==================================================================
  // 6. 反向推荐：配方里有风险，但用户还没把这一项设为关注
  //    —— 这是竞品「无差别打分」给不出的东西
  //
  // 标准编号一律从规则库取，推理层不得自己写死。
  // ==================================================================
  var CONFIG = null;

  function configure(cfg) { CONFIG = cfg || null; }

  function getConfig() {
    if (CONFIG) return CONFIG;
    var g = (typeof globalThis !== 'undefined' ? globalThis : this);
    if (g && g.CFG) CONFIG = g.CFG;
    return CONFIG;
  }

  // 引用某个关注项将会命中的规则：规则编号 + 规则库里的标准出处
  function citeRules(interestId, group) {
    var cfg = getConfig();
    if (!cfg || !cfg.rules) return '';
    var out = [];
    cfg.rules.forEach(function (r) {
      var ids = r.interestIds || [];
      var w = r.when || {};
      var hitRule = ids.indexOf(interestId) >= 0
        || (!interestId && group && w.interestGroup === group)
        || (group && w.interestGroupIn && w.interestGroupIn.indexOf(group) >= 0);
      if (!hitRule) return;
      var src = (r.sources || [])[0] || '';
      out.push(r.id + (src ? '（' + src + '）' : ''));
    });
    return out.slice(0, 2).join('、');
  }
  function suggestInterests(result, profile) {
    var out = [];
    if (!result) return out;
    var have = (profile && profile.interests) || [];
    var has = function (n) { return have.indexOf(n) >= 0; };
    var hasGroup = function (g) {
      return have.some(function (n) { var r = byName(n); return r && r.group === g; });
    };

    var tags = {};
    (result.ingredients || []).forEach(function (r) {
      if (!r.kb) return;
      (r.kb.tags || []).forEach(function (t) { tags[t] = (tags[t] || 0) + 1; });
    });

    if ((tags['添加糖'] || tags['糖浆类']) && !has('控糖')) {
      out.push({
        name: '控糖',
        reason: '配料表含添加糖 / 糖浆类来源（' + (tags['添加糖'] || tags['糖浆类']) + ' 项）',
        ruleIds: citeRules('I-03', '代谢')
      });
    }
    if (tags['乳蛋白'] && !hasGroup('乳制品')) {
      out.push({
        name: '乳糖不耐受 / 牛奶蛋白过敏',
        reason: '配料表含乳蛋白来源，两种关注项的处理方式相反，需要你确认是哪一种',
        ruleIds: citeRules('', '乳制品')
      });
    }
    if (tags['坚果'] && !has('坚果过敏')) {
      out.push({ name: '坚果过敏', reason: '配料表含坚果来源', ruleIds: citeRules('I-04', '坚果') });
    }
    if ((tags['小麦'] || tags['麸质']) && !has('麸质')) {
      out.push({ name: '麸质', reason: '配料表含小麦 / 麸质来源', ruleIds: citeRules('I-05', '麸质') });
    }
    if (tags['蛋类'] && !has('鸡蛋过敏')) {
      out.push({ name: '鸡蛋过敏', reason: '配料表含蛋类来源', ruleIds: citeRules('I-06', '蛋类') });
    }
    var nut = result.nutrition && result.nutrition.sodium;
    if (nut != null && !has('控钠')) {
      out.push({
        name: '控钠',
        reason: '营养成分表标注钠 ' + nut + ' mg/100g',
        ruleIds: citeRules('I-08', '代谢')
      });
    }
    return out;
  }

  // ==================================================================
  // 7. 界面用：把意图翻译成可展示的标签
  // ==================================================================
  function describeIntent(intent) {
    var chips = [];
    (intent.interests || []).forEach(function (x) {
      chips.push({ kind: 'interest', id: x.id, label: x.name, via: x.via || '' });
    });
    (intent.goals || []).forEach(function (g) {
      chips.push({ kind: 'goal', id: g.id, label: g.label, via: '' });
    });
    (intent.topics || []).forEach(function (n) {
      chips.push({ kind: 'topic', id: '', label: n, via: '提及但未确认是你的情况' });
    });
    return chips;
  }

  return {
    configure: configure,
    parseIntent: parseIntent,
    buildProfile: buildProfile,
    parseIntake: parseIntake,
    suggestInterests: suggestInterests,
    describeIntent: describeIntent,
    INTEREST_MAP: INTEREST_MAP,
    GOAL_MAP: GOAL_MAP
  };
});
