/* Nuvia Agent · 编排层（A5 主动追问 + A6 结论组织 + 双通道）
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACOrchestrator
 *   Node    const orch = require('./食安查-编排.js')
 *
 * 职责：把意图理解、缺口判定、工具调用、结论组织串成一条可运行的链路。
 *
 * 流程：
 *   用户说一句话
 *     → 意图理解（A1）翻译成关注项 / 细分 / 摄入量
 *     → 缺口判定（A3）看还缺什么、该不该问
 *     → 工具调用（A4）要事实
 *     → 结论组织（A6）四件套：结论 / 依据链 / 缺口声明 / 下一步动作
 *     → 自检：依据链与等级必须来自规则库，模型不得改写
 *
 * 双通道：
 *   决策全部由确定性状态机定义，模型只负责把结论说成人话。
 *   模型改写依据链或等级 → 判定为违规 → 丢弃模型输出，退回规则通道。
 *   因此「断网降级后结论与依据链一字不差」是结构性保证，不是承诺。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACOrchestrator = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  function createOrchestrator(opts) {
    opts = opts || {};
    var engine = opts.engine;
    var cfg = opts.cfg;
    var tools = opts.tools;
    var session = opts.session;
    var agent = opts.agent;
    var gap = opts.gap;

    var modelAdapter = opts.modelAdapter || null;   // fn(conclusion) -> {headline, body}
    var syncedCalls = 0;

    // ==============================================================
    // A6 自我约束：依据链与等级必须来自规则库
    // ==============================================================
    function validate(conclusion) {
      var violations = [];
      var ruleMap = {};
      (cfg.rules || []).forEach(function (r) { ruleMap[r.id] = r; });
      var stdCodes = (cfg.std || []).map(function (s) { return s.code; });

      (conclusion.reasons || []).forEach(function (r) {
        var rule = ruleMap[r.ruleId];
        if (!rule) {
          violations.push({ type: 'unknown_rule', ruleId: r.ruleId, detail: '依据链引用了规则库中不存在的规则' });
          return;
        }
        var legal = [];
        if (rule.level) legal.push(rule.level);
        if (rule.levelBy && rule.levelBy.levels) {
          rule.levelBy.levels.forEach(function (l) { legal.push(l.level); });
        }
        if (legal.indexOf(r.level) < 0) {
          violations.push({
            type: 'illegal_level', ruleId: r.ruleId, level: r.level,
            detail: '等级「' + r.level + '」不在规则允许的取值内'
          });
        }
        (r.sources || []).forEach(function (src) {
          var known = (rule.sources || []).indexOf(src) >= 0
            || stdCodes.some(function (code) { return String(src).indexOf(code) >= 0; })
            || (cfg.kb || []).some(function (k) { return String(k.source || '').indexOf(src) >= 0; });
          if (!known) {
            violations.push({
              type: 'fabricated_source', ruleId: r.ruleId, source: src,
              detail: '依据来源「' + src + '」不在规则库、标准库或知识库中'
            });
          }
        });
        if (/\{\{[^}]*\}\}/.test(r.why || '')) {
          violations.push({ type: 'unresolved_placeholder', ruleId: r.ruleId, detail: '结论文案残留未插值占位符' });
        }
      });

      // 结论等级必须与依据链里的最高等级一致
      if (conclusion.verdict && (conclusion.reasons || []).length) {
        var rank = { high: 3, mid: 2, low: 1, unknown: 0 };
        var top = conclusion.reasons.reduce(function (m, r) {
          return Math.max(m, rank[r.level] == null ? 0 : rank[r.level]);
        }, 0);
        if (conclusion.verdict.level !== 'unknown' && top > (rank[conclusion.verdict.level] || 0)) {
          violations.push({
            type: 'verdict_downgraded', detail: '结论等级低于依据链中的最高等级',
            expected: top, actual: conclusion.verdict.level
          });
        }
      }

      return { ok: violations.length === 0, violations: violations };
    }

    // ==============================================================
    // A6 结论组织：四件套
    // ==============================================================
    function compose(result, report) {
      if (!result) {
        return {
          verdict: { level: 'unknown', title: '无法确认', summary: '本次分析未能产出结论。' },
          reasons: [], gaps: [], actions: [],
          coverage: report ? report.coverage : null,
          channel: 'rule', headline: '无法确认', wording: null, violations: []
        };
      }
      var reasons = (result.findings || []).map(function (f) {
        return {
          ruleId: f.ruleId, name: f.name, level: f.level, levelTxt: f.levelTxt,
          why: f.why, steps: f.steps || [], sources: f.srcItems || [],
          prescription: f.prescription || null
        };
      });
      var gaps = (report ? report.gaps : []).map(function (g) {
        return {
          id: g.id, level: g.level, title: g.title, detail: g.detail,
          remedy: g.remedy || null, blocks: g.blocks
        };
      });
      var actions = [];
      (result.findings || []).forEach(function (f) {
        if (!f.prescription) return;
        (f.prescription.alternatives || []).forEach(function (a) {
          actions.push({ type: 'alternative', text: a, for: f.name });
        });
        (f.prescription.checks || []).forEach(function (c) {
          actions.push({ type: 'check', text: c, for: f.name });
        });
      });

      var conclusion = {
        verdict: clone(result.verdict),
        reasons: reasons,
        gaps: gaps,
        actions: actions,
        coverage: report ? report.coverage : null,
        evidence: result.evidence || null,
        channel: 'rule',
        headline: '',
        wording: null,
        violations: []
      };

      var v = validate(conclusion);
      conclusion.violations = v.violations;

      // 模型通道：只允许改写措辞
      if (modelAdapter && v.ok) {
        try {
          var rewritten = modelAdapter(clone(conclusion));
          if (rewritten && rewritten.headline) {
            if (rewritten.level && rewritten.level !== conclusion.verdict.level) {
              conclusion.violations.push({
                type: 'model_changed_level', detail: '模型试图改写风险等级',
                expected: conclusion.verdict.level, actual: rewritten.level
              });
            } else {
              conclusion.wording = { headline: rewritten.headline, body: rewritten.body || '' };
              conclusion.channel = 'model';
            }
          }
        } catch (e) {
          conclusion.violations.push({ type: 'model_failed', detail: '模型通道不可用：' + (e && e.message ? e.message : '未知错误') });
        }
      }

      conclusion.headline = conclusion.wording
        ? conclusion.wording.headline
        : (conclusion.verdict.title + '：' + conclusion.verdict.summary);
      return conclusion;
    }

    // ==============================================================
    // 工具调用留痕
    // ==============================================================
    function syncCalls() {
      var calls = tools.getCalls();
      for (var i = syncedCalls; i < calls.length; i++) {
        var c = calls[i];
        session.addToolCall({ name: c.name, ok: c.ok, summary: c.summary, ms: c.ms });
      }
      syncedCalls = calls.length;
    }

    // ==============================================================
    // 主循环
    // ==============================================================
    function buildInput(ctx) {
      var s = session.get();
      var input = clone((ctx && ctx.input) || {});
      var prof = s.profile.interests.length
        ? { interests: s.profile.interests.slice(), clarify: clone(s.profile.clarify) }
        : (input.profile || { interests: [], clarify: {} });
      input.profile = {
        interests: prof.interests || [],
        clarify: prof.clarify || {},
        intake: s.intake || null
      };
      return input;
    }

    // 走一步：缺口判定 → 追问 / 操作建议 / 结论
    function step(ctx, extra) {
      extra = extra || {};
      var s = session.get();
      var input = buildInput(ctx);
      var tr = tools.call('analyze_product', { input: input });
      syncCalls();
      var result = tr.ok ? tr.data : null;
      var report = gap.detectGaps({
        result: result, input: input, profile: input.profile
      });
      var action = gap.nextAction(report, { asked: s.gaps.asked, round: s.gaps.round });

      if (action.type === 'ask') {
        var q = session.pushMessage({
          role: 'agent', text: action.question, kind: 'question',
          meta: { gapId: action.gapId, round: action.round, blocks: action.blocks, why: action.why }
        });
        return { type: 'question', action: action, report: report, result: result, message: q, applied: extra.applied || [] };
      }
      if (action.type === 'remedy') {
        var rm = session.pushMessage({
          role: 'agent', text: action.remedy, kind: 'remedy',
          meta: { gapId: action.gapId, title: action.title, why: action.why }
        });
        return { type: 'remedy', action: action, report: report, result: result, message: rm, applied: extra.applied || [] };
      }
      var conclusion = compose(result, report);
      var cm = session.pushMessage({
        role: 'agent', text: conclusion.headline, kind: 'conclusion',
        meta: { channel: conclusion.channel, verdict: conclusion.verdict, coverage: conclusion.coverage }
      });
      return {
        type: 'conclusion', conclusion: conclusion, action: action,
        report: report, result: result, message: cm, applied: extra.applied || []
      };
    }

    // 用户说了一句话
    function handle(text, ctx) {
      var s = session.get();
      session.pushMessage({ role: 'user', text: String(text == null ? '' : text), kind: 'text' });

      var intent = agent.parseIntent(text);
      var applied = [];

      if (intent.interests.length) {
        var prof = agent.buildProfile(intent);
        session.setProfile(prof);
        applied.push('关注项：' + prof.interests.join('、'));
      }
      if (intent.clarify && intent.clarify.lactose) {
        var cur = session.get().profile;
        session.setProfile({ interests: cur.interests, clarify: Object.assign({}, cur.clarify, intent.clarify) });
      }
      if (intent.intake && intent.intake.mode === 'grams' && intent.intake.value > 0) {
        session.patch({ intake: { mode: 'grams', value: intent.intake.value } });
        applied.push('摄入量：' + intent.intake.value + ' g');
      } else if (intent.intake && intent.intake.mode === 'package' && intent.intake.value != null) {
        session.patch({ intake: { mode: 'package', value: intent.intake.value } });
        applied.push('摄入量：' + (intent.intake.value >= 1 ? '整份' : (intent.intake.value * 100) + '% 份'));
      }

      // 意图带来的提醒：目标与边界
      var notes = [];
      (intent.notes || []).forEach(function (n) { notes.push(n); });
      if (intent.ambiguity) notes.push(intent.ambiguity.reason);
      (intent.topics || []).forEach(function (t) { notes.push('「' + t + '」你只是提到了，没确认是你的情况，因此没有写进档案。'); });
      (intent.negated || []).forEach(function (t) { notes.push('「' + t + '」你说了不要，已排除。'); });
      (intent.aboutOthers || []).forEach(function (t) { notes.push('「' + t + '」是别人的情况，没有套到你身上。'); });

      var out = step(ctx, { applied: applied });
      out.intent = intent;
      out.notes = notes;
      return out;
    }

    // 回答一个追问
    function answer(question, value, ctx) {
      var s = session.get();
      var gapId = (question && question.gapId) || '';
      var profile = clone(s.profile);
      var intake = s.intake;

      if (gapId === 'G-NO-INTEREST') {
        profile = { interests: [value], clarify: profile.clarify };
      } else if (gapId === 'G-CLARIFY') {
        profile.clarify = Object.assign({}, profile.clarify, { lactose: value });
        profile.interests = [value === 'allergy' ? '牛奶蛋白过敏' : '乳糖不耐受'];
      } else if (gapId === 'G-INTAKE' || gapId === 'G-NUTRITION+G-INTAKE') {
        var num = parseFloat(value);
        intake = (!isNaN(num) && num > 0) ? { mode: 'grams', value: num } : { mode: 'package', value: 1 };
      }

      session.setProfile(profile);
      if (intake) session.patch({ intake: intake });

      var asked = s.gaps.asked.slice();
      if (gapId && asked.indexOf(gapId) < 0) asked.push(gapId);
      session.patch({ gaps: { asked: asked, round: (s.gaps.round || 0) + 1 } });

      session.pushMessage({
        role: 'user', text: String(value), kind: 'answer',
        meta: { gapId: gapId }
      });
      return step(ctx, {});
    }

    function setModelAdapter(fn) { modelAdapter = fn || null; }
    function getChannel() { return modelAdapter ? 'model' : 'rule'; }
    function describeChannel() {
      return modelAdapter
        ? { channel: 'model', label: '模型驱动', detail: '结论与依据链由规则引擎产出，模型只改写措辞。' }
        : { channel: 'rule', label: '规则驱动', detail: '未接入模型或模型不可用，当前由确定性规则通道产出，结论与依据链一字不差。' };
    }

    return {
      handle: handle,
      answer: answer,
      syncCalls: syncCalls,
      compose: compose,
      validate: validate,
      step: step,
      setModelAdapter: setModelAdapter,
      getChannel: getChannel,
      describeChannel: describeChannel
    };
  }

  return { createOrchestrator: createOrchestrator };
});
