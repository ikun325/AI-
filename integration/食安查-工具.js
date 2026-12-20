/* Nuvia Agent · 工具调用层（A4）
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACTools
 *   Node    const tools = require('./食安查-工具.js')
 *
 * 职责：把规则引擎的既有能力包装成 Agent 可以编排的工具。
 *
 * 四条纪律：
 *   1. 工具只搬运事实，不生成结论 —— 结论只能由 analyze_product 产出。
 *   2. 工具入参出参都是纯 JSON，不吐自然语言（自然语言在编排层组织）。
 *   3. 每次调用都要留痕（名称 / 入参 / 结果摘要 / 耗时），界面上要能看见。
 *   4. 工具失败不得白屏：返回 ok:false 与可读原因，由编排层决定降级。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACTools = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TOOL_SPEC = [
    { name: 'analyze_product', label: '单品全量分析', desc: '对一件商品做完整判定，产出结论、依据链、含量区间、摄入量折算' },
    { name: 'infer_label', label: '配料表推断', desc: '在未读到配料表时按图片与已知信息推断成分' },
    { name: 'analyze_basket', label: '购物篮分析', desc: '分析一批商品之间的交叉污染路径' },
    { name: 'lookup_ingredient', label: '成分知识查询', desc: '按成分名或别名查知识条目：法规依据、限量、谁能吃、谁不能吃' },
    { name: 'calc_intake', label: '摄入量折算', desc: '结合包装规格与实际食用量，算出糖与钠的单次摄入量占全天参考目标的比例' },
    { name: 'lookup_standard', label: '标准条款查询', desc: '按标准编号查条款名称、状态与实施日期' }
  ];

  function createTools(opts) {
    opts = opts || {};
    var engine = opts.engine;
    var cfg = opts.cfg;
    var calls = [];
    var seq = 0;
    var now = opts.now || function () { return Date.now(); };

    function record(name, args, ok, summary, ms) {
      calls.push({
        seq: ++seq, name: name, args: args || {}, ok: ok,
        summary: summary || '', ms: ms == null ? 0 : ms, at: now()
      });
    }

    function ok(name, args, data, summary, t0) {
      record(name, args, true, summary, now() - t0);
      return { ok: true, tool: name, data: data, summary: summary };
    }
    function fail(name, args, reason, t0) {
      record(name, args, false, reason, now() - t0);
      return { ok: false, tool: name, error: reason, data: null };
    }

    // ---------- 1. 单品全量分析 ----------
    function analyze_product(args) {
      var t0 = now();
      try {
        var r = engine.analyze(args.input || {});
        var att = (r.attention || []).length;
        var unc = (r.uncertainties || []).length;
        var summary = '状态 ' + r.status + '；需关注 ' + att + ' 项；无法确认 ' + unc + ' 项';
        if (r.consumption && r.consumption.length) {
          summary += '；摄入量折算 ' + r.consumption.length + ' 项';
        }
        return ok('analyze_product', args, r, summary, t0);
      } catch (e) {
        return fail('analyze_product', args, '分析失败：' + (e && e.message ? e.message : '未知错误'), t0);
      }
    }

    // ---------- 2. 配料表推断 ----------
    function infer_label(args) {
      var t0 = now();
      try {
        var res = engine.inferContent(args.input || {}, args.name || '');
        var names = (res && res.ingredients ? res.ingredients : []).map(function (x) { return x.name || x; });
        return ok('infer_label', args, res,
          names.length ? '推断出 ' + names.length + ' 项成分：' + names.join('、') : '未能推断出成分', t0);
      } catch (e) {
        return fail('infer_label', args, '推断失败：' + (e && e.message ? e.message : '未知错误'), t0);
      }
    }

    // ---------- 3. 购物篮分析 ----------
    function analyze_basket(args) {
      var t0 = now();
      try {
        var b = engine.analyzeBasket(args.items || [], args.profile || { interests: [], clarify: {} });
        var summary = '分析 ' + (b.items || []).length + ' 件商品；交叉污染路径 ' + (b.carries || []).length + ' 条';
        return ok('analyze_basket', args, b, summary, t0);
      } catch (e) {
        return fail('analyze_basket', args, '购物篮分析失败：' + (e && e.message ? e.message : '未知错误'), t0);
      }
    }

    // ---------- 4. 成分知识查询 ----------
    function lookup_ingredient(args) {
      var t0 = now();
      var q = String((args && args.name) || '').trim();
      if (!q) return fail('lookup_ingredient', args, '缺少成分名', t0);
      var hit = null;
      (cfg.kb || []).forEach(function (k) {
        if (hit) return;
        if (k.name === q) { hit = k; return; }
        if ((k.aliases || []).indexOf(q) >= 0) { hit = k; return; }
        if ((k.checkWords || []).indexOf(q) >= 0) { hit = k; return; }
      });
      if (!hit) return fail('lookup_ingredient', args, '知识库中没有「' + q + '」的条目', t0);
      var data = {
        id: hit.id, name: hit.name, tags: hit.tags || [], desc: hit.desc,
        basis: hit.basis, limit: hit.limit, forWho: hit.forWho, notForWho: hit.notForWho,
        source: hit.source, updated: hit.updated, role: hit.role,
        availableForms: hit.availableForms || [], checkWords: hit.checkWords || [],
        primaryMetric: hit.primaryMetric || null,
        composition: hit.composition || null
      };
      return ok('lookup_ingredient', args, data,
        hit.id + ' ' + hit.name + '｜依据 ' + (hit.source || '未标注'), t0);
    }

    // ---------- 5. 摄入量折算 ----------
    function calc_intake(args) {
      var t0 = now();
      try {
        var r = engine.analyze(args.input || {});
        var list = r.consumption || [];
        if (!list.length) {
          return ok('calc_intake', args, [], '本次未产生摄入量折算（缺营养成分表或未设定食用量）', t0);
        }
        var summary = list.map(function (c) {
          var pct = String(c.ratioPct == null ? '' : c.ratioPct);
          if (pct && pct.indexOf('%') < 0) pct += '%';
          return (c.metricLabel || c.metric) + ' ' + c.per + '（占 ' + pct + '）';
        }).join('；');
        return ok('calc_intake', args, list, summary, t0);
      } catch (e) {
        return fail('calc_intake', args, '摄入量折算失败：' + (e && e.message ? e.message : '未知错误'), t0);
      }
    }

    // ---------- 6. 标准条款查询 ----------
    function lookup_standard(args) {
      var t0 = now();
      var q = String((args && args.code) || '').trim();
      if (!q) return fail('lookup_standard', args, '缺少标准编号', t0);
      var hit = null;
      (cfg.std || []).forEach(function (s) {
        if (!hit && s.code === q) hit = s;
      });
      if (!hit) return fail('lookup_standard', args, '标准库中没有「' + q + '」', t0);
      return ok('lookup_standard', args, hit,
        hit.code + '《' + hit.name + '》· ' + hit.status, t0);
    }

    var IMPL = {
      analyze_product: analyze_product,
      infer_label: infer_label,
      analyze_basket: analyze_basket,
      lookup_ingredient: lookup_ingredient,
      calc_intake: calc_intake,
      lookup_standard: lookup_standard
    };

    // ---------- 统一入口 ----------
    function call(name, args) {
      if (!IMPL[name]) {
        return { ok: false, tool: name, error: '没有名为「' + name + '」的工具', data: null };
      }
      return IMPL[name](args || {});
    }

    return {
      call: call,
      analyze_product: analyze_product,
      infer_label: infer_label,
      analyze_basket: analyze_basket,
      lookup_ingredient: lookup_ingredient,
      calc_intake: calc_intake,
      lookup_standard: lookup_standard,
      spec: TOOL_SPEC,
      getCalls: function () { return calls.slice(); },
      resetCalls: function () { calls = []; seq = 0; }
    };
  }

  return { createTools: createTools, TOOL_SPEC: TOOL_SPEC };
});
