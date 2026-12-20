/* Nuvia Agent · 缺口判定层（A3）
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACGap
 *   Node    const gap = require('./食安查-缺口判定.js')
 *
 * 职责：把「这次分析还缺什么」翻译成三件事
 *   1. 缺口的等级 —— 阻断整体 / 只阻断一部分 / 只降置信
 *   2. 每个缺口到底挡住了哪些结论（规则编号从规则库取）
 *   3. 下一步该问什么 —— 追问、给操作建议、还是直接给结论
 *
 * 核心判定式：
 *   缺口 = 规则声明的需求（rule.needs） − 当前实际具备的输入
 * 规则自己声明它需要营养成分表 / 需要细分 / 需要食用量 / 需要关注项，
 * 本层不臆造缺失，也不硬编码规则编号。
 *
 * 四条纪律：
 *   1. 判定必须建立在引擎真实字段上，不得臆造缺失。
 *   2. 每个追问必须绑定一个「被阻断的结论」，说不出就不许问。
 *   3. 追问轮数上限 3；能一轮问完的绝不拆成两轮。
 *   4. 与当前商品无关的缺口不追问 —— 不问「用不上的问题」。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACGap = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 引擎不确定性编号 → 等级。answer 决定是「追问」还是「只给操作建议」。
  var UNCERTAINTY_SPEC = {
    'U-001': { level: 'blocking', answer: 'remedy', title: '图像模糊' },
    'U-002': { level: 'blocking', answer: 'remedy', title: '反光遮挡' },
    'U-003': { level: 'blocking', answer: 'remedy', title: '字迹过小' },
    'U-010': { level: 'degrading', answer: 'none', title: '复合配料子配料未展开' },
    'U-020': { level: 'degrading', answer: 'none', title: '未标注可能含致敏原提示' },
    'U-011': { level: 'degrading', answer: 'none', title: '配料表未标示具体含量占比' },
    'U-030': { level: 'degrading', answer: 'none', title: '配料表与营养成分表冲突' },
    'U-040': { level: 'degrading', answer: 'none', title: '营养成分表口径非每百克' },
    'U-050': { level: 'degrading', answer: 'none', title: '知识库无该成分条目' },
    'U-060': { level: 'degrading', answer: 'none', title: '约束互斥，区间为空' },
    'U-070': { level: 'degrading', answer: 'none', title: '结论依赖经验先验' },
    'U-080': { level: 'degrading', answer: 'none', title: '标签数值在配料表中找不到来源' },
    'U-090': { level: 'partial', answer: 'ask', title: '实际食用量未设定' }
  };

  // 追问按此顺序出；同一组内的缺口合并成一轮
  var PRIORITY = ['G-IMAGE', 'G-NO-INTEREST', 'G-CLARIFY', 'G-NUTRITION', 'G-INTAKE'];

  var MAX_ROUNDS = 3;

  var CONFIG = null;

  function configure(cfg) { CONFIG = cfg || null; }

  function getConfig() {
    if (CONFIG) return CONFIG;
    var g = (typeof globalThis !== 'undefined' ? globalThis : this);
    if (g && g.CFG) CONFIG = g.CFG;
    return CONFIG;
  }

  function rules() { var c = getConfig(); return (c && c.rules) || []; }
  function interestCfg() { var c = getConfig(); return (c && c.interests) || []; }

  // 需要某项输入的规则编号（来自规则库声明，不硬编码）
  function rulesNeeding(need) {
    return rules().filter(function (r) {
      return (r.needs || []).indexOf(need) >= 0;
    }).map(function (r) { return r.id; });
  }

  // 需要关注项的规则编号
  function rulesNeedingInterest() {
    return rules().filter(function (r) {
      var w = r.when || {};
      return (r.interestIds && r.interestIds.length)
        || w.interestGroup || (w.interestGroupIn && w.interestGroupIn.length);
    }).map(function (r) { return r.id; });
  }

  function productHasDairy(result) {
    return (result.ingredients || []).some(function (r) {
      if (!r.kb) return false;
      var t = r.kb.tags || [];
      return t.indexOf('乳蛋白') >= 0 || t.indexOf('乳糖来源') >= 0;
    });
  }

  function interestNames(result) {
    return (result.interests || []).map(function (i) { return i.name; });
  }

  // ==================================================================
  // 主判定
  // ==================================================================
  function detectGaps(ctx) {
    ctx = ctx || {};
    var result = ctx.result || {};
    var input = ctx.input || {};
    var profile = ctx.profile || {};

    var gaps = [];
    var quality = (input.image && input.image.quality) || {};
    var names = interestNames(result);
    var hasInterest = names.length > 0;
    var hasDairyInterest = names.indexOf('乳糖不耐受') >= 0 || names.indexOf('牛奶蛋白过敏') >= 0;
    var hasMetabolic = names.indexOf('控糖') >= 0 || names.indexOf('控钠') >= 0;
    var hasNutrition = !!input.nutrition &&
      (names.indexOf('控糖') < 0 || input.nutrition.sugar != null) &&
      (names.indexOf('控钠') < 0 || input.nutrition.sodium != null);
    var hasIntake = !!(profile.intake && profile.intake.mode);
    var imageFail = quality.blur || quality.glare || quality.smallText;

    // ---------- 1. 图像质量门限：阻断整体，而且不追问 ----------
    if (imageFail) {
      var uImg = (result.uncertainties || []).filter(function (u) {
        return UNCERTAINTY_SPEC[u.id] && UNCERTAINTY_SPEC[u.id].answer === 'remedy';
      })[0];
      gaps.push({
        id: 'G-IMAGE',
        kind: 'image',
        level: 'blocking',
        answer: 'remedy',
        title: '图像质量未通过门限',
        detail: '图片模糊、反光或字迹过小，逐项识别不可靠，引擎已整体降级为无法确认。',
        blocks: { scope: '全部结论', ruleIds: ['R-001'] },
        question: null,
        options: [],
        why: '图像质量不过时，连配料表都读不准，此时追问个人信息没有意义 —— 先把图拍清楚。',
        remedy: uImg ? (uImg.remedy || '') : '将包装平放重拍，或手动输入配料表文字',
        uncertaintyId: uImg ? uImg.id : null
      });
      return wrap(gaps, result);
    }

    // ---------- 2. 没有关注项：阻断全部针对个人的判定 ----------
    // 注意：关注项「已选但待细分」（pendingClarify 非空）也算用户表达过关注，
    // 此时反问「你最关心什么」是蠢问题 —— 该问的是细分。
    var pending = result.pendingClarify || [];
    if (!hasInterest && !pending.length) {
      gaps.push({
        id: 'G-NO-INTEREST',
        kind: 'interest',
        level: 'blocking',
        answer: 'ask',
        title: '尚未设置关注项',
        detail: '没有关注项时，引擎只能回答「这个产品含什么」，无法回答「对你意味着什么」。',
        blocks: { scope: '全部针对个人的判定', ruleIds: rulesNeedingInterest() },
        question: '你最关心什么？选一个就行，后面随时能改。',
        options: interestCfg().map(function (i) {
          return { label: i.name, value: i.name, group: i.group };
        }),
        why: '没有关注项，任何风险等级都是猜的 —— 先定「跟谁比」才谈得上结论。',
        remedy: null,
        uncertaintyId: null
      });
    }

    // ---------- 3. 乳制品组未细分 ----------
    if (pending.length) {
      var p0 = pending[0];
      var key = p0.clarifyKey;
      var cands = interestCfg().filter(function (i) { return i.clarifyKey === key; });
      var relevant = productHasDairy(result);
      gaps.push({
        id: 'G-CLARIFY',
        kind: 'clarify',
        level: relevant ? 'partial' : 'degrading',
        answer: relevant ? 'ask' : 'none',
        title: '乳制品关注项未细分',
        detail: relevant
          ? '你的档案里选了乳制品关注项，但还没说明是乳糖不耐受还是牛奶蛋白过敏。'
          : '你的档案里有一项乳制品关注项还没细分，但这款产品不含乳制品，本次不影响结论。',
        blocks: {
          scope: '乳制品相关判定',
          ruleIds: rulesNeeding('clarify')
        },
        question: relevant ? '你关注的是乳糖不耐受，还是牛奶蛋白过敏？' : null,
        options: relevant ? cands.map(function (i) {
          return { label: i.name, value: i.clarifyValue };
        }) : [],
        why: '同一个成分，对乳糖不耐受和牛奶蛋白过敏的处理方式完全相反，系统不会替你假设。',
        remedy: null,
        uncertaintyId: null
      });
    }

    // ---------- 4. 缺营养成分表 ----------
    if (hasMetabolic && !hasNutrition) {
      gaps.push({
        id: 'G-NUTRITION',
        kind: 'nutrition',
        level: 'partial',
        answer: 'ask',
        title: '缺营养成分表',
        detail: '成分级结论已经可以给出，但糖与钠的含量、以及一次吃多少占全天多少，要靠营养成分表才算得出来。',
        blocks: { scope: '糖与钠的含量判定、摄入量折算', ruleIds: rulesNeeding('nutrition') },
        question: '能翻到背面，把营养成分表拍一下吗？糖和钠的摄入量要靠它才算得出来。',
        options: [],
        why: '成分级结论照给，缺的只是「这一次吃下去占全天多少」这一层。',
        remedy: null,
        uncertaintyId: null
      });
    }

    // ---------- 5. 缺实际食用量 ----------
    // 与营养成分表是两件独立的事（一个是再拍一张，一个是给个数），
    // 因此两者同时缺失时合并成一问，而不是分两轮问。
    if (hasMetabolic && !hasIntake) {
      gaps.push({
        id: 'G-INTAKE',
        kind: 'intake',
        level: 'partial',
        answer: 'ask',
        title: '未设定每次实际食用量',
        detail: '同样的糖含量，一次吃一块和一次吃一包，结论完全不同。',
        blocks: { scope: '单次实际摄入量评估', ruleIds: rulesNeeding('intake') },
        question: '一次大概吃多少？（几片、几勺，或直接给克数）',
        options: [],
        why: '摄入量折算需要你这一次的实际食用量，系统不会替你假设吃多少。',
        remedy: null,
        uncertaintyId: 'U-090'
      });
    }

    // ---------- 6. 引擎已识别的不确定性 → 降置信项 ----------
    (result.uncertainties || []).forEach(function (u) {
      var spec = UNCERTAINTY_SPEC[u.id];
      if (!spec) return;
      if (spec.answer === 'ask' && u.id === 'U-090') return;  // 已由 G-INTAKE 覆盖
      gaps.push({
        id: 'G-' + u.id,
        kind: 'uncertainty',
        level: spec.level,
        answer: 'none',
        title: spec.title,
        detail: u.detail || '',
        blocks: { scope: '部分结论的覆盖面', ruleIds: [] },
        question: null,
        options: [],
        why: '这类缺失不影响结论能不能给，只影响覆盖到哪些成分、可靠到什么程度。',
        remedy: u.remedy || null,
        uncertaintyId: u.id
      });
    });

    return wrap(gaps, result);
  }

  // ==================================================================
  // 汇总：分档 + 覆盖率
  // ==================================================================
  function wrap(gaps, result) {
    var blocking = gaps.filter(function (g) { return g.level === 'blocking'; });
    var partial = gaps.filter(function (g) { return g.level === 'partial'; });
    var degrading = gaps.filter(function (g) { return g.level === 'degrading'; });

    var total = (result.ingredients || []).length;
    var missing = (result.missing || []).length;

    return {
      gaps: gaps,
      blocking: blocking,
      partial: partial,
      degrading: degrading,
      coverage: {
        total: total,
        covered: Math.max(0, total - missing),
        missing: missing,
        scope: blocking.length ? '整体阻断'
          : partial.length ? '成分级结论可给，含量级结论待补'
            : '全部结论可给',
        uncovered: result.missing || []
      },
      evidence: result.evidence || null,
      status: result.status || 'unknown'
    };
  }

  // ==================================================================
  // 下一步动作：追问 / 操作建议 / 直接给结论
  // ==================================================================
  // opts.asked —— 已经问过的缺口编号（避免重复问）
  function nextAction(report, opts) {
    opts = opts || {};
    var asked = opts.asked || [];
    var round = (opts.round || 0) + 1;

    var byId = {};
    (report.gaps || []).forEach(function (g) { byId[g.id] = g; });

    // 1) 图像质量不通过：不是追问，是操作建议
    if (byId['G-IMAGE']) {
      return {
        type: 'remedy',
        round: 0,
        gapId: 'G-IMAGE',
        title: byId['G-IMAGE'].title,
        detail: byId['G-IMAGE'].detail,
        remedy: byId['G-IMAGE'].remedy,
        blocks: byId['G-IMAGE'].blocks,
        why: byId['G-IMAGE'].why
      };
    }

    // 2) 追问顺序：关注项 → 细分 → 营养成分表 + 食用量（后两者合并）
    var order = ['G-NO-INTEREST', 'G-CLARIFY', 'G-NUTRITION', 'G-INTAKE'];
    var next = null;
    for (var i = 0; i < order.length; i++) {
      var g = byId[order[i]];
      if (!g || g.answer !== 'ask') continue;
      if (asked.indexOf(g.id) >= 0) continue;
      next = g;
      break;
    }

    if (!next) {
      var left = (report.blocking || []).concat(report.partial || []).filter(function (g) {
        return g.answer === 'ask';
      });
      return {
        type: 'conclude',
        round: 0,
        note: left.length
          ? '需要补充的信息仍未取得，以下结论只覆盖已核查的部分。'
          : '没有阻断项，结论已覆盖本次可核查的全部内容。',
        coverage: report.coverage
      };
    }

    if (round > MAX_ROUNDS) {
      return {
        type: 'conclude',
        round: 0,
        note: '追问轮数已达上限（' + MAX_ROUNDS + ' 轮），不再继续追问，以下结论只覆盖已核查的部分。',
        coverage: report.coverage
      };
    }

    // 营养成分表与食用量合并成一问 —— 能一轮问完的绝不拆成两轮
    var merged = [next];
    if (next.id === 'G-NUTRITION') {
      var gi = byId['G-INTAKE'];
      if (gi && gi.answer === 'ask' && asked.indexOf('G-INTAKE') < 0) merged.push(gi);
    }

    var ruleIds = [];
    merged.forEach(function (g) {
      (g.blocks.ruleIds || []).forEach(function (r) { if (ruleIds.indexOf(r) < 0) ruleIds.push(r); });
    });

    var question = merged[0].question;
    var why = merged[0].why;
    if (merged.length > 1) {
      question = '能翻到背面拍下营养成分表吗？另外一次大概吃多少？（几片 / 几勺 / 多少克）';
      why = '这两项一起补上，就能给出「一次吃多少、占全天多少」的可执行结论。';
    }

    return {
      type: 'ask',
      round: round,
      gapId: merged.length > 1 ? 'G-NUTRITION+G-INTAKE' : next.id,
      gapIds: merged.map(function (g) { return g.id; }),
      title: merged.length > 1 ? '缺营养成分表与实际食用量' : next.title,
      question: question,
      options: merged.length > 1 ? [] : (next.options || []),
      why: why,
      blocks: {
        scope: merged.map(function (g) { return g.blocks.scope; }).join('；'),
        ruleIds: ruleIds
      },
      coverage: report.coverage
    };
  }

  // ==================================================================
  // 界面用：一句话说清「缺什么、为什么问、还差什么」
  // ==================================================================
  function summarize(report, action) {
    var lines = [];
    if (action && action.type === 'ask') {
      lines.push('当前挡住的：' + action.blocks.scope +
        (action.blocks.ruleIds.length ? '（' + action.blocks.ruleIds.join('、') + '）' : ''));
    }
    if (report.blocking.length) {
      lines.push('阻断项 ' + report.blocking.length + ' 项：' + report.blocking.map(function (g) { return g.title; }).join('、'));
    }
    if (report.partial.length) {
      lines.push('半阻断项 ' + report.partial.length + ' 项：' + report.partial.map(function (g) { return g.title; }).join('、'));
    }
    if (report.degrading.length) {
      lines.push('降置信项 ' + report.degrading.length + ' 项：' + report.degrading.map(function (g) { return g.title; }).join('、'));
    }
    lines.push('覆盖：' + report.coverage.covered + ' / ' + report.coverage.total + ' 项成分，' + report.coverage.scope);
    return lines;
  }

  return {
    configure: configure,
    detectGaps: detectGaps,
    nextAction: nextAction,
    summarize: summarize,
    UNCERTAINTY_SPEC: UNCERTAINTY_SPEC,
    MAX_ROUNDS: MAX_ROUNDS
  };
});
