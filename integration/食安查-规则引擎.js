/* Nuvia 规则引擎 v1.0
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SAEngine
 *   Node    const {createEngine} = require('./食安查-规则引擎.js')
 *
 * 设计约束（对应差异化报告第七章）：
 *   1. 标准条文与限量数值只从规则库读取，不允许在推理过程中被模型改写。
 *   2. 每条结论必须同时具备：原文定位 / 依据来源 / 命中链路，缺一不得输出。
 *   3. 未命中依据时降级为“无法确认”，禁止以默认安全的方式掩盖缺失。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SAEngine = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var LEVEL_RANK = { high: 3, mid: 2, low: 1, unknown: 0 };
  var IMAGE_CONF_THRESHOLD = 0.75;   // R-001 图像质量门限
  var PER_LINE = 4;                  // 配料表每行标注项数（用于原文定位）

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj || {}, key); }
  // 规则文案里的 {{占位符}} 由当前分析结果填充，
  // 避免规则写死样例数值——手动录入任意产品时不会带出上一款产品的数字
  function interp(text, c) {
    if (!text) return text;
    return String(text).replace(/\{\{(\w+)\}\}/g, function (m, k) {
      var v = c[k];
      return (v === undefined || v === null || v === '') ? '未提供' : String(v);
    });
  }

  function baseName(s) {
    var m = String(s).match(/^(.*?)（/);
    return (m ? m[1] : String(s)).trim();
  }
  function uniq(arr) {
    var out = [], seen = {};
    arr.forEach(function (v) {
      var k = baseName(v);
      if (!seen[k]) { seen[k] = 1; out.push(v); }
    });
    return out;
  }

  function createEngine(config) {
    if (!config) throw new Error('createEngine 需要规则库配置');

    var KB = new Map();
    config.kb.forEach(function (k) {
      KB.set(k.name, k);
      (k.aliases || []).forEach(function (a) { if (!KB.has(a)) KB.set(a, k); });
    });
    var INTEREST = new Map();
    config.interests.forEach(function (i) { INTEREST.set(i.name, i); });
    var RULE = new Map();
    config.rules.forEach(function (r) { RULE.set(r.id, r); });
    var UNC = new Map();
    config.uncertainty.forEach(function (u) { UNC.set(u.id, u); });


    function validateCustomInterest(value) {
      var name = String(value || '').trim();
      if (name.length < 2 || name.length > 12) return { error: '请填写 2–12 字的完整配料名称，避免单字造成误匹配' };
      if (!/^[\u3400-\u9fffA-Za-z0-9·-]+$/.test(name) || /^[0-9]+$/.test(name)) return { error: '名称仅支持中英文、数字、· 和 -，不能是纯数字' };
      if (INTEREST.has(name)) return { error: '已有内置项「' + name + '」，请在上方勾选' };
      var key = name.toLowerCase();
      var match = config.kb.filter(function (k) {
        return [k.name].concat(k.aliases || []).some(function (n) { return n.toLowerCase() === key; });
      })[0];
      if (!match) return { error: '配料库未收录「' + name + '」，暂不能设置提醒。请填写包装上的完整配料名称，如花生或山梨酸钾' };
      return { name: match.name.length <= 12 && !/[，（）()、 ]/.test(match.name) ? match.name : name };
    }

    // ---------- 解析 ----------
    function resolveIngredients(input) {
      var missing = (input.kbMissing) || [];
      var out = [];
      (input.ingredients || []).forEach(function (raw, i) {
        var kb = KB.get(raw) || null;
        var isMissing = !kb || missing.indexOf(raw) >= 0 || (kb && missing.indexOf(kb.name) >= 0);
        out.push({ raw: raw, index: i + 1, kb: isMissing ? null : kb, unknown: isMissing });
      });
      return out;
    }

    // ---------- 关注项生效判定（含细分确认） ----------
    function resolveInterests(profile) {
      var clar = (profile && profile.clarify) || {};
      var names = (profile && profile.interests) || [];
      var groups = new Map();
      var custom = [];
      var effective = [], pending = [], invalid = [];
      names.forEach(function (n) {
        var it = INTEREST.get(n);
        if (!it) {
          var checked = validateCustomInterest(n);
          if (checked.error) { invalid.push(n); return; }
          n = checked.name;
          custom.push({
            id: 'custom:' + n,
            name: n,
            group: '自定义',
            matchTags: [],
            customName: n
          });
          return;
        }
        if (!groups.has(it.group)) groups.set(it.group, []);
        groups.get(it.group).push(it);
      });
      groups.forEach(function (list, group) {
        var needClarify = list.filter(function (i) { return i.needClarify; });
        if (needClarify.length) {
          var key = needClarify[0].clarifyKey;
          var cv = clar[key];
          if (cv) {
            var pick = needClarify.filter(function (i) { return i.clarifyValue === cv; })[0];
            if (!pick) {
              // 用户可能只勾选了乳制品组中的一项，按细分值回退到完整关注项表
              pick = config.interests.filter(function (i) {
                return i.clarifyKey === key && i.clarifyValue === cv;
              })[0];
            }
            if (pick) effective.push(pick);
          } else { pending.push(needClarify[0]); }
        } else {
          list.forEach(function (i) { effective.push(i); });
        }
      });
      custom.forEach(function (i) { effective.push(i); });
      return { effective: effective, pending: pending, invalid: invalid };
    }

    // ---------- 规则匹配 ----------
    function matchedInterests(rule, ctx) {
      var w = rule.when || {};
      var ids = rule.interestIds || [];
      var need = ids.length || w.interestGroup || (w.interestGroupIn && w.interestGroupIn.length);
      if (!need) return [];
      var out = ctx.interests.effective.filter(function (i) {
        if (ids.length) return ids.indexOf(i.id) >= 0;
        if (w.interestGroup) return i.group === w.interestGroup;
        if (w.interestGroupIn) return w.interestGroupIn.indexOf(i.group) >= 0;
        return false;
      });
      if (w.clarifyValue) out = out.filter(function (i) { return i.clarifyValue === w.clarifyValue; });
      return out.length ? out : null;   // null = 不命中
    }

    function matchedIngredients(rule, ctx) {
      var w = rule.when || {};
      var ints = matchedInterests(rule, ctx);
      if (ints === null) return null;
      if (w.customMatch) {
        var customItems = [];
        ctx.resolved.forEach(function (res) {
          var matched = ints.some(function (i) {
            return ingredientNamesMatch(i.name, res.raw) ||
              (res.kb && ingredientNamesMatch(i.name, res.kb.name));
          });
          if (!matched) return;
          customItems.push({
            raw: res.raw,
            index: res.index,
            unknown: false,
            kb: res.kb || {
              id: 'CUSTOM:' + res.raw,
              name: res.raw,
              source: '用户自述忌口',
              role: '添加原料',
              tags: ['自定义']
            }
          });
        });
        return { ints: ints, items: customItems };
      }
      var items = [];
      ctx.resolved.forEach(function (res) {
        if (!res.kb) return;
        var tags = res.kb.tags || [];
        var hit = false;
        if (w.tag) hit = tags.indexOf(w.tag) >= 0;
        else if (w.tagAny) {
          hit = tags.some(function (t) { return w.tagAny.indexOf(t) >= 0; });
          if (hit && ints.length) {
            hit = ints.some(function (i) {
              var mt = i.matchTags || [];
              return !mt.length || mt.some(function (t) { return w.tagAny.indexOf(t) >= 0; });
            });
          }
        } else if (ints.length) {
          hit = ints.some(function (i) {
            var mt = i.matchTags || [];
            return mt.some(function (t) { return tags.indexOf(t) >= 0; });
          });
        }
        if (hit) items.push(res);
      });
      return { ints: ints, items: items };
    }

    function ingredientNamesMatch(a, b) {
      a = String(a || '').replace(/[\s（()）]/g, '').toLowerCase();
      b = String(b || '').replace(/[\s（()）]/g, '').toLowerCase();
      if (!a || !b) return false;
      var ka = config.kb.find(function (k) {
        return [k.name].concat(k.aliases || []).some(function (n) {
          return String(n).replace(/[\s（()）]/g, '').toLowerCase() === a;
        });
      });
      var kb = config.kb.find(function (k) {
        return [k.name].concat(k.aliases || []).some(function (n) {
          return String(n).replace(/[\s（()）]/g, '').toLowerCase() === b;
        });
      });
      return a === b || !!(ka && kb && ka === kb);
    }

    // 找出驱动本条规则的关注项，并给出其致敏原标签
    function drivingAllergen(rule, ctx) {
      var ids = rule.interestIds || [];
      if (!ids.length) return null;
      var ALG = { 'I-02': '乳制品', 'I-04': '坚果', 'I-05': '麸质', 'I-06': '蛋类' };
      var hit = ctx.interests.effective.filter(function (i) { return ids.indexOf(i.id) >= 0; })[0];
      if (!hit) return null;
      return { interest: hit, label: ALG[hit.id] || '致敏原' };
    }

    function globalRuleHit(rule, ctx) {
      var w = rule.when || {};
      if (has(w, 'noAllergenAdvisory')) {
        var ids = rule.interestIds || [];
        return ctx.hasAllergenAdvisory === false && ctx.interests.effective.some(function (i) {
          return ids.indexOf(i.id) >= 0;
        });
      }
      if (has(w, 'hasFolded')) return ctx.folded.length > 0;
      return false;
    }

    // 依据数值挑选等级。同一指标的不同取值必须落到不同等级，
    // 不允许对所有取值返回同一个结论。
    function pickLevel(rule, ctx) {
      var spec = rule.levelBy;
      if (!spec) {
        return {
          level: rule.level, levelTxt: rule.levelTxt,
          why: rule.why, tags: rule.tags || [], chain: rule.chain || []
        };
      }
      var val = ctx.nutrition ? ctx.nutrition[spec.metric] : null;
      if (val == null) {
        // 该指标在营养成分表中缺失：无法按数值定级，回落到规则声明的兜底等级
        if (!rule.fallbackLevel) return null;
        return {
          level: rule.fallbackLevel.level, levelTxt: rule.fallbackLevel.levelTxt,
          why: rule.fallbackLevel.why, tags: rule.fallbackLevel.tags || [],
          chain: rule.fallbackLevel.chain || [], fallback: true
        };
      }
      for (var i = 0; i < spec.levels.length; i++) {
        var L = spec.levels[i];
        if (L.min != null && val < L.min) continue;
        if (L.max != null && val >= L.max) continue;
        return {
          level: L.level, levelTxt: L.levelTxt,
          why: L.why, tags: L.tags || [], chain: L.chain || [], value: val
        };
      }
      return null;
    }

    // 比例型等级（用于单次摄入量占每日参考目标的比例）
    function pickRatioLevel(rule, ratio) {
      var spec = rule.levelBy;
      if (!spec) return { level: rule.level, levelTxt: rule.levelTxt, why: rule.why, tags: rule.tags || [], chain: rule.chain || [] };
      for (var i = 0; i < spec.levels.length; i++) {
        var L = spec.levels[i];
        if (L.minRatio != null && ratio < L.minRatio) continue;
        if (L.maxRatio != null && ratio >= L.maxRatio) continue;
        return { level: L.level, levelTxt: L.levelTxt, why: L.why, tags: L.tags || [], chain: L.chain || [], value: ratio };
      }
      return null;
    }

    function nutritionRuleHit(rule, ctx) {
      var w = rule.when || {};
      var ints = matchedInterests(rule, ctx);
      if (ints === null || !ctx.nutrition) return null;
      var metric = w.nutritionMetric;
      if (!metric) return null;
      var val = ctx.nutrition[metric];
      if (val == null) return null;
      if (w.metricMin != null && val < w.metricMin) return null;
      if (w.noTagIn && w.noTagIn.length) {
        // 条件：配料表中不含带这些标签的成分
        // 例如糖来源未在配料表单列时，改由「糖含量分级」规则判定，避免重复出结论
        var has = ctx.resolved.some(function (r) {
          if (!r.kb) return false;
          var tags = r.kb.tags || [];
          return w.noTagIn.some(function (t) { return tags.indexOf(t) >= 0; });
        });
        if (has) return null;
      }
      var lv = pickLevel(rule, ctx);
      if (!lv) return null;
      return { ints: ints, value: val, metric: metric, over: val >= (w.metricMin || 0), level: lv };
    }

    // ---------- 原文定位 ----------
    function locate(res) {
      var line = Math.ceil(res.index / PER_LINE);
      var col = ((res.index - 1) % PER_LINE) + 1;
      return '配料表第 ' + line + ' 行第 ' + col + ' 项「' + res.kb.name + '」';
    }

    function buildSteps(rule, ctx, primary, also, chainCtx, lv) {
      var steps = [];
      if (primary) {
        steps.push({ h: '原文定位', c: locate(primary) + '。原文一字未改，排序位置已标注用于含量区间推断。' });
      } else if (rule.locateText) {
        steps.push({ h: '原文定位', c: interp(rule.locateText, chainCtx || {}) });
      } else {
        steps.push({ h: '原文定位', c: '配料表全文中 ' + interp((lv && lv.why) || rule.why || '', chainCtx || {}) });
      }
      var src = (rule.sources || []).slice();
      if (primary && primary.kb && primary.kb.source) src.push(primary.kb.id + '（' + primary.kb.source + '）');
      steps.push({ h: '依据来源', c: src.join('；') + '。' + (rule.note || '') });
      var chainSrc = (lv && lv.chain && lv.chain.length) ? lv.chain : (rule.chain || []);
      var chain = chainSrc.map(function (c) { return interp(c, chainCtx || {}); });
      if (also && also.length) {
        chain.push('同标签命中成分：' + also.map(function (r) { return r.kb.name; }).join('、') + '（已一并核对）');
      }
      steps.push({ h: '命中链路', c: chain.join(' → ') + '。' });
      return steps;
    }

    function pickPrimary(items) {
      if (!items.length) return null;
      var added = items.filter(function (r) { return r.kb.role !== '基底原料'; });
      return (added[0] || items[0]);
    }

    // ---------- 含量区间推断 ----------
    function nutritionValueFor(kb, nutrition) {
      if (!nutrition) return null;
      var tags = kb.tags || [];
      if (tags.indexOf('添加糖') >= 0 && nutrition.sugar != null) return nutrition.sugar;
      if (tags.indexOf('蛋白质') >= 0 && nutrition.protein != null) return nutrition.protein;
      return null;
    }

    // 从区间集合中取某个成分的区间
    function rangeOf(ranges, targetName) {
      if (!targetName) return null;
      var r = ranges.filter(function (x) { return x.ingredient === targetName; })[0];
      if (!r) return null;
      return {
        ingredient: r.ingredient, index: r.index,
        lower: r.lower, lowerFrom: r.lowerFrom, upper: r.upper, upperPure: r.upperPure,
        empty: r.empty,
        strength: r.strength, narrowed: r.narrowed, budget: r.budget,
        prior: r.prior, steps: r.steps
      };
    }

    // 兼容旧调用：按成分名取区间
    function inferContent(ctx, targetName) {
      return rangeOf(inferRanges(ctx, { maxItems: 20 }), targetName);
    }

    // ================================================================
    // 配料表数学引擎
    //   L1 排序上界：GB 7718 递减排列 → 第 k 位成分 ≤ 100/k g/100g
    //   L2 标签回代：营养成分表总量 → 成分占比更紧的上界
    //   L3 预算分摊：总量 ÷ 该成分的成分系数 → 上界
    //   L4 一致性校验：标签数值无法由配料表解释时降级为无法确认
    // ================================================================

    function round1(n) { return Math.round(n * 10) / 10; }

    function parseGrams(sizeStr) {
      if (!sizeStr) return null;
      var m = String(sizeStr).match(/([\d.]+)\s*(g|克|ml|毫升|kg|千克)/i);
      if (!m) return null;
      var n = parseFloat(m[1]);
      var u = m[2].toLowerCase();
      if (u === 'kg' || u === '千克') return n * 1000;
      return n;   // g 与 mL 均按克近似折算
    }

    // 成分系数：保守取区间下端，用于收紧上界；宽松取区间上端，用于核算最大供给量
    function compositionValue(kb, metric, loose) {
      if (!kb || !kb.composition) return null;
      var c = kb.composition[metric];
      if (!c) return null;
      if (c.range && c.range.length === 2) return loose ? c.range[1] : c.range[0];
      return c.value;
    }

    function inferRanges(ctx, opts) {
      opts = opts || {};
      var maxItems = opts.maxItems || 8;
      var out = [];
      var METRIC_LABEL = { sugar: '糖', fat: '脂肪', protein: '蛋白质', carb: '碳水化合物', sodium: '钠' };
      var C = config.constraints || {};
      var orderBasis = (C.order && C.order.basis) || '配料按加入量递减顺序排列';
      var n = ctx.resolved.length;
      for (var i = 0; i < n && out.length < maxItems; i++) {
        var res = ctx.resolved[i];
        if (!res.kb) continue;
        var idx = res.index;
        var upperPure = round1(100 / idx);
        var upper = upperPure;
        var strength = '强';
        var steps = [];
        steps.push({
          tier: '标准条款',
          text: orderBasis + ' → ' + res.kb.name + ' 列第 ' + idx + ' 位，含量 ≤ ' + upperPure + ' g/100g。'
        });

        // L3 预算分摊：只使用该成分的主要贡献指标，避免用非主要指标得出过松或过紧的界
        var budget = null;
        var pm = res.kb.primaryMetric;
        if (pm && res.kb.composition && ctx.nutrition) {
          var total = ctx.nutrition[pm];
          var f = compositionValue(res.kb, pm, false);
          if (total != null && f != null && f > 0) {
            var cap = round1(total / f * 100);
            if (cap < upper) {
              budget = { metric: pm, total: total, f: f, cap: cap };
              upper = cap;
              var pmLabel = METRIC_LABEL[pm] || pm;
              var pmUnit = pm === 'sodium' ? 'mg' : 'g';
              steps.push({
                tier: '标签事实',
                text: '营养成分表' + pmLabel + ' ' + total + ' ' + pmUnit + '/100g，' + res.kb.name + '每 100 g 约提供 ' + f + ' ' +
                  pmUnit + pmLabel + ' → ' + res.kb.name + ' ≤ ' + cap +
                  ' g/100g（区间上界收窄 ' + Math.round((1 - cap / upperPure) * 100) + '%）。'
              });
            }
          }
        }

        // L2 下界：仅当该指标的全部来源都排在目标成分之后（含自身）时成立。
        // 由递减排列 x_j ≤ x_i 与 v = Σ f_j·x_j 可得 x_i ≥ v / Σ f_j。
        var lower = 0, lowerFrom = null, lowerVal = null, lowerUnit = 'g/100g';
        var METRICS = ['sugar', 'fat', 'protein', 'carb', 'sodium'];
        for (var mi = 0; mi < METRICS.length; mi++) {
          var mm = METRICS[mi];
          var vv = ctx.nutrition ? ctx.nutrition[mm] : null;
          if (vv == null) continue;
          var unknown = ctx.resolved.some(function (rr) {
            if (!rr.kb || rr.kb.compositionIgnored) return false;
            return compositionValue(rr.kb, mm, true) == null;
          });
          if (unknown) continue;   // 存在系数未知的成分（如复合配料），该指标不可核算
          var contribs = ctx.resolved.filter(function (rr) {
            if (!rr.kb || rr.kb.compositionIgnored) return false;
            var ff = compositionValue(rr.kb, mm, true);   // 取系数区间上端，保证下界不过大
            return ff != null && ff > 0;
          });
          if (!contribs.length) continue;
          var earlier = contribs.some(function (rr) { return rr.index < idx; });
          if (earlier) continue;   // 存在排在之前的来源时，该指标给不出下界
          var sumF = 0;
          contribs.forEach(function (rr) { sumF += compositionValue(rr.kb, mm, true); });
          if (sumF <= 0) continue;
          var lb = round1(vv / sumF * 100);
          if (lb > lower) {
            lower = lb;
            lowerVal = vv;
            lowerUnit = mm === 'sodium' ? 'mg/100g' : 'g/100g';
            lowerFrom = (METRIC_LABEL[mm] || mm) + '（来源：' + contribs.map(function (rr) { return rr.kb.name; }).join('、') + '）';
          }
        }
        if (lower > 0) {
          steps.push({
            tier: '标签事实',
            text: '营养成分表' + lowerFrom + '的合计为 ' + lowerVal + ' ' + lowerUnit + '，且全部来源均排在第 ' + idx + ' 位之后，按递减排列 ' +
              res.kb.name + ' ≥ ' + lower + ' g/100g。'
          });
        }

        // 先验假设：强度为弱，必须显式标注
        var pri = (C.priors && C.priors[res.kb.name]) || null;
        if (pri && pri.upper < upper) {
          steps.push({
            tier: '先验假设',
            text: pri.why + ' → 上界收窄至约 ' + pri.upper + ' g/100g。此步依赖经验先验而非标签事实，标注为弱约束。'
          });
          upper = pri.upper;
          strength = '弱';
        }

        // 下界大于上界 → 约束互斥，区间为空，不得输出一个自相矛盾的区间
        var empty = lower > upper;
        out.push({
          ingredient: res.kb.name, kbId: res.kb.id, kb: res.kb, index: idx,
          lower: lower, lowerFrom: lowerFrom, upper: round1(upper), upperPure: upperPure,
          empty: empty,
          strength: strength, budget: budget, prior: pri,
          narrowed: upper < upperPure,
          steps: steps
        });
      }
      return out;
    }

    // L4 一致性校验：标签数值是否可能由配料表解释
    function checkConsistency(ctx, ranges) {
      var res = { issues: [], unlisted: [], checked: false, orderConflict: false };
      if (!ctx.nutrition || !ranges.length) return res;
      var tracked = ['sugar', 'fat', 'protein', 'carb', 'sodium'];
      for (var m = 0; m < tracked.length; m++) {
        var metric = tracked[m];
        var v = ctx.nutrition[metric];
        if (v == null) continue;
        var known = true;
        var maxSupply = 0;
        var contributors = [];
        for (var i = 0; i < ctx.resolved.length; i++) {
          var r = ctx.resolved[i];
          if (!r.kb) { known = false; break; }
          if (r.kb.compositionIgnored) continue;      // 香精等：贡献可忽略，按 0 计
          var f = compositionValue(r.kb, metric, true);  // 宽松端用于核算最大供给量
          if (f == null) { known = false; break; }
          var rg = ranges.filter(function (x) { return x.ingredient === r.kb.name; })[0];
          var u = rg ? rg.upper : round1(100 / r.index);
          maxSupply += (f / 100) * u;
          if (f > 0) contributors.push(r.kb.name);
        }
        if (!known) continue;
        res.checked = true;
        if (maxSupply <= 0.0001 && v > 0) {
          // 标签有数值，但配料表里没有任何成分能提供该数值：来源未单列
          res.unlisted.push({
            metric: metric, label: v,
            detail: '营养成分表标示 ' + metric + ' ' + v + '（每 100 g），但配料表中没有任何成分能为它提供来源。'
          });
          continue;
        }
        if (v > maxSupply * 1.02 + 0.5) {
          res.issues.push({
            metric: metric, label: v, maxSupply: round1(maxSupply),
            contributors: contributors,
            detail: '营养成分表标示 ' + metric + ' ' + v + '（每 100 g），但按配料表各项成分的成分系数与其含量上界核算，最多只能提供约 ' +
              round1(maxSupply) + '（每 100 g）。标签数值无法由配料表解释。'
          });
        }
      }
      return res;
    }

    // ---------- 单次实际摄入量分析 ----------
    function analyzeConsumption(ctx) {
      var out = [];
      if (!ctx.nutrition) return out;
      if (ctx.nutrition.basis && ctx.nutrition.basis !== 'per100g') {
        return out;   // 口径为「每份」时不折算，避免口径混用
      }
      var sizeGrams = parseGrams(ctx.product && ctx.product.size);
      var intake = ctx.profile.intake || null;
      var grams = null, intakeText = '', assumed = false;
      if (intake && intake.mode === 'grams' && intake.value > 0) {
        grams = intake.value;
        intakeText = grams + ' g';
      } else if (intake && intake.mode === 'package' && sizeGrams) {
        grams = sizeGrams * (intake.value || 1);
        intakeText = (intake.value || 1) + ' 份（' + round1(grams) + ' g）';
      } else if (sizeGrams) {
        grams = sizeGrams;
        intakeText = '整份（' + round1(grams) + ' g）';
        assumed = true;
      }
      if (!grams) return out;

      var targets = config.nutritionTargets || {};
      var MAP = { sugar: 'I-03', sodium: 'I-08' };
      Object.keys(MAP).forEach(function (metric) {
        var per100g = ctx.nutrition[metric];
        if (per100g == null) return;
        var interest = ctx.interests.effective.filter(function (i) { return i.id === MAP[metric]; })[0];
        if (!interest) return;
        var target = targets[metric];
        if (!target) return;
        var per = per100g / 100 * grams;
        var ratio = per / target.dailyMax;
        var lv = null;
        for (var ri = 0; ri < (config.rules || []).length; ri++) {
          if (config.rules[ri].scope === 'consumption') {
            lv = pickRatioLevel(config.rules[ri], ratio);
            break;
          }
        }
        out.push({
          level: lv ? lv.level : null,
          levelTxt: lv ? lv.levelTxt : null,
          interest: interest, interestName: interest.name,
          metric: metric, metricLabel: target.label,
          per100g: per100g, unit: target.unit,
          per: round1(per), grams: round1(grams),
          daily: target.dailyMax, dailyText: target.dailyMax + ' ' + target.unit,
          ratio: ratio, ratioPct: Math.round(ratio * 100) + '%',
          assumed: assumed, intakeText: intakeText,
          basis: target.basis
        });
      });
      return out;
    }

    // ---------- 行动处方：结论 / 替代路径 / 核对动作 ----------
    function buildPrescription(finding, rule) {
      var kb = finding.kb;
      var forms = [], words = [];
      if (kb) {
        forms = kb.availableForms || [];
        words = kb.checkWords || [];
      }
      if (rule && rule.prescription) {
        forms = forms.concat(rule.prescription.alternatives || []);
        words = words.concat(rule.prescription.checks || []);
      }
      if (!forms.length && !words.length) return null;
      return {
        conclusion: finding.why,
        alternatives: forms,
        checks: words
      };
    }

    // ---------- Agent 工作流程轨迹：六阶段闭环 ----------
    function buildAgentTrace(ctx, res) {
      var t = [];
      var ints = ctx.interests.effective.map(function (i) { return i.name; });
      var pending = ctx.interests.pending.map(function (i) { return i.name; });
      t.push({
        stage: '理解需求',
        status: ints.length ? 'done' : 'pending',
        detail: ints.length
          ? '读取本机健康档案：' + ints.join('、') + (pending.length ? '；其中「' + pending.join('、') + '」含义不同，需要进一步细分确认。' : '。')
          : '尚未设置关注项，无法给出针对你的结论。'
      });
      var imgOk = !(ctx.quality.blur || ctx.quality.glare || ctx.quality.smallText);
      t.push({
        stage: '识别信息',
        status: ctx.resolved.length ? 'done' : 'pending',
        detail: ctx.resolved.length
          ? '从标签读出 ' + ctx.resolved.length + ' 项配料成分' +
            (ctx.nutrition ? '，并读到营养成分表。' : '，未读到营养成分表，含量类判断无法成立。') +
            (imgOk ? '' : '（图像质量门限未通过，以下判断仅基于文字。）')
          : '未能读出配料表内容。'
      });
      t.push({
        stage: '调用规则与知识库',
        status: res.ruleIds.length ? 'done' : 'pending',
        detail: res.ruleIds.length
          ? '命中规则 ' + res.ruleIds.join('、') + '；逐条比对规则库条目，每条结论都带原文定位与依据来源。'
          : '未命中任何判定规则。'
      });
      t.push({
        stage: '发现缺失',
        status: (res.uncertainties.length || res.missing.length) ? 'done' : 'done',
        detail: (res.uncertainties.length || res.missing.length)
          ? '主动标记 ' + res.uncertainties.length + ' 项无法确认' +
            (res.missing.length ? '，' + res.missing.length + ' 项成分知识库无条目' : '') + '，不以默认值代替。'
          : '配料表各项成分均有知识条目与标签事实支撑，未发现信息缺失。'
      });
      t.push({
        stage: '主动追问',
        status: pending.length ? 'pending' : 'done',
        detail: pending.length
          ? '需要你先确认：' + pending.join('、') + '——同一成分对不同关注项意味着完全不同的处理方式。'
          : '关注项已明确，无需追问。'
      });
      t.push({
        stage: '给出建议',
        status: res.verdict ? 'done' : 'pending',
        detail: res.verdict
          ? res.verdict.title + '：' + res.verdict.summary +
            (res.prescriptionCount ? '并给出 ' + res.prescriptionCount + ' 条可执行的下一步（替代路径与核对动作）。' : '')
          : '尚无可给出的结论。'
      });
      return t;
    }

    // ---------- 证据充分度：区分「已核查未发现」与「证据不足」 ----------
    function evidenceSufficiency(res) {
      var checked = res.ingredients.length;
      var missing = res.missing.length;
      var unc = res.uncertainties.length;
      if (res.status === 'unknown') {
        return {
          level: 'insufficient', label: '证据不足',
          detail: '关键信息缺失，本次不给出针对你的结论。'
        };
      }
      if (!unc && !missing) {
        return {
          level: 'sufficient', label: '已完整核查',
          detail: '配料表 ' + checked + ' 项成分全部有据可查，结论覆盖全部配料。'
        };
      }
      var bits = [];
      if (missing) bits.push(missing + ' 项成分知识库无条目');
      if (unc) bits.push(unc + ' 项存在标签或图像层面的信息缺失');
      return {
        level: 'partial', label: '部分核查',
        detail: '已核查 ' + checked + ' 项成分，' + bits.join('、') + '；结论不覆盖这些部分。'
      };
    }

    // ---------- 主流程 ----------
    function analyze(input) {
      input = input || {};
      // ---------- 形状归一 ----------
      // 引擎是公开 API，任何非预期形状都不能让它抛异常。
      // 归一后不合法的部分按「缺失」处理，并交由不确定性引擎如实标注，
      // 而不是让整页崩掉。
      var img = (input.image && typeof input.image === 'object') ? input.image : { confidence: 1, quality: {} };
      if (typeof img.confidence !== 'number' || !isFinite(img.confidence)) img.confidence = 1;
      var quality = (img.quality && typeof img.quality === 'object') ? img.quality : {};
      var nutrition = (input.nutrition && typeof input.nutrition === 'object') ? input.nutrition : null;
      var profile = (input.profile && typeof input.profile === 'object') ? input.profile : { interests: [], clarify: {} };
      if (!Array.isArray(profile.interests)) profile.interests = [];
      profile.interests = profile.interests.map(function (name) { return name === '乳糖不耐' ? '乳糖不耐受' : name; });
      if (!profile.clarify || typeof profile.clarify !== 'object') profile.clarify = {};
      var ingList = Array.isArray(input.ingredients) ? input.ingredients : [];
      ingList = ingList.filter(function (x) { return typeof x === 'string' && x.length; });
      var folded = Array.isArray(input.foldedIngredients) ? input.foldedIngredients : [];
      var conflicts = Array.isArray(input.conflicts) ? input.conflicts : [];
      var product = (input.product && typeof input.product === 'object') ? input.product : {};
      var normInput = {
        product: product, image: img, ingredients: ingList, nutrition: nutrition,
        hasAllergenAdvisory: input.hasAllergenAdvisory === true,
        foldedIngredients: folded, conflicts: conflicts,
        kbMissing: Array.isArray(input.kbMissing) ? input.kbMissing : [],
        profile: profile
      };

      var ctx = {
        image: img, quality: quality, nutrition: nutrition,
        product: product,
        profile: profile,
        interests: resolveInterests(profile),
        hasAllergenAdvisory: input.hasAllergenAdvisory === true,
        folded: folded,
        conflicts: conflicts,
        resolved: resolveIngredients(normInput)
      };
      ctx.missing = ctx.resolved.filter(function (r) { return r.unknown; });

      // ---------- 动态文案上下文 ----------
      var nut = nutrition || {};
      var ALG_BY_INTEREST = { 'I-02': '乳制品', 'I-04': '坚果', 'I-05': '麸质', 'I-06': '蛋类' };
      var hasLactase = ctx.resolved.some(function (r) {
        return r.kb && (r.kb.tags || []).indexOf('乳糖水解') >= 0;
      });
      ctx.base = {
        product: (input.product && input.product.name) || '该产品',
        size: (input.product && input.product.size) || '',
        sugar: nut.sugar != null ? nut.sugar : null,
        protein: nut.protein != null ? nut.protein : null,
        fat: nut.fat != null ? nut.fat : null,
        sodium: nut.sodium != null ? nut.sodium : null,
        basis: nut.basis === 'perServing' ? '每份' : '每 100g',
        allergen: '致敏原',
        lactase: hasLactase
          ? '配料表含乳糖酶，乳糖已做水解处理'
          : '配料表未见乳糖水解成分，乳糖未被分解',
        folded: ctx.folded.length ? ctx.folded.join('、') : '复合配料'
      };
      // 与 R-060 保持同一套「过敏类关注项」口径
      var ALLERGY_IDS = ['I-02', 'I-04', 'I-05', 'I-06'];
      ctx.hasAllergenInterest = ctx.interests.effective.some(function (i) {
        return ALLERGY_IDS.indexOf(i.id) >= 0;
      });

      var ruleHits = [], findings = [], noted = [];

      // R-001 图像质量门限
      var imageFail = (img.confidence != null && img.confidence < IMAGE_CONF_THRESHOLD) ||
        quality.blur === true || quality.glare === true || quality.smallText === true;
      if (imageFail) {
        ruleHits.push({ rule: RULE.get('R-001'), ints: [], items: [], scope: 'image' });
      }

      config.rules.forEach(function (rule) {
        if (rule.id === 'R-001') return;
        if (rule.scope === 'global') {
          if (globalRuleHit(rule, ctx)) {
            ruleHits.push({ rule: rule, ints: [], items: [], scope: 'global' });
          }
          return;
        }
        if (rule.scope === 'nutrition') {
          var nh = nutritionRuleHit(rule, ctx);
          if (nh) {
            ruleHits.push({ rule: rule, ints: nh.ints, items: [], scope: 'nutrition', value: nh.value, over: nh.over, level: nh.level });
          }
          return;
        }
        if (rule.scope === 'consumption') {
          if (!analyzeConsumption(ctx).length) return;
          ruleHits.push({ rule: rule, ints: [], items: [], scope: 'consumption' });
          return;
        }
        if (rule.scope === 'basket') {
          // 购物篮级判断在 analyzeBasket() 中单独执行，此处不参与单品分析
          return;
        }
        var m = matchedIngredients(rule, ctx);
        if (!m || !m.items.length) return;
        ruleHits.push({ rule: rule, ints: m.ints, items: m.items, scope: 'ingredient' });
      });

      // 命中链路排序：按优先级
      ruleHits.sort(function (a, b) {
        var pa = a.rule.prio == null ? 99 : a.rule.prio, pb = b.rule.prio == null ? 99 : b.rule.prio;
        if (pa !== pb) return pa - pb;
        return LEVEL_RANK[b.rule.level] - LEVEL_RANK[a.rule.level];
      });

      ruleHits.forEach(function (hit) {
        var rule = hit.rule;
        if (rule.scope === 'image') {
          findings.push({
            id: rule.id, ruleId: rule.id, name: '本次拍摄信息不足', also: [],
            level: rule.level, levelTxt: rule.levelTxt, why: rule.why,
            tags: [['p-unk', '无法确认 · 图像质量']], steps: buildSteps(rule, ctx, null, null)
          });
          return;
        }
        if (rule.scope === 'global') {
          var gdrv = drivingAllergen(rule, ctx);
          var gctx = Object.assign({}, ctx.base, {
            name: rule.display || rule.name, kb: '',
            allergen: gdrv ? gdrv.label : ctx.base.allergen
          });
          var gf = {
            id: rule.id, ruleId: rule.id, name: rule.display || rule.name, also: [],
            level: rule.level, levelTxt: rule.levelTxt, why: interp(rule.why, gctx),
            tags: rule.tags || [], steps: buildSteps(rule, ctx, null, null, gctx)
          };
          gf.prescription = buildPrescription(gf, rule);
          findings.push(gf);
          return;
        }
        if (rule.scope === 'nutrition') {
          var nl = hit.level;
          var nctx = Object.assign({}, ctx.base, {
            name: rule.display || rule.name,
            metric: hit.metric, metricValue: hit.value
          });
          findings.push({
            id: rule.id, ruleId: rule.id, name: rule.display || rule.name, also: [],
            level: nl.level, levelTxt: nl.levelTxt, why: interp(nl.why, nctx),
            tags: nl.tags || [], steps: buildSteps(rule, ctx, null, null, nctx, nl),
            link: rule.link || null
          });
          return;
        }
        if (rule.scope === 'consumption') {
          var cons = analyzeConsumption(ctx);
          cons.forEach(function (c) {
            var cl = pickRatioLevel(rule, c.ratio);
            if (!cl) return;
            if (rule.interestIds && rule.interestIds.indexOf(c.interest.id) < 0) return;
            var cctx = Object.assign({}, ctx.base, {
              interest: c.interestName,
              metricLabel: c.metricLabel,
              per100g: c.per100g, unit: c.unit,
              per: c.per + ' ' + c.unit,
              daily: c.dailyText,
              ratioPct: c.ratioPct,
              intakeText: c.intakeText,
              name: c.metricLabel
            });
            c.level = cl.level; c.levelTxt = cl.levelTxt;
            var f = {
              id: rule.id + ':' + c.metric, ruleId: rule.id,
              name: c.metricLabel + '摄入量', also: [],
              level: cl.level, levelTxt: cl.levelTxt, why: interp(cl.why, cctx),
              tags: cl.tags || [], steps: buildSteps(rule, ctx, null, null, cctx, cl),
              consumption: c
            };
            f.prescription = buildPrescription(f, rule);
            findings.push(f);
          });
          return;
        }
        // 成分级：命中成分去重
        var byName = new Map();
        hit.items.forEach(function (r) { byName.set(r.kb.name, r); });
        var items = Array.from(byName.values());
        var ilv = pickLevel(rule, ctx);
        if (!ilv) return;
        if (rule.noteOnly) {
          // 仅记录类（法规允许成分）逐成分出结论，便于逐条核对
          items.forEach(function (r) {
            var nctx = Object.assign({}, ctx.base, { name: r.kb.name, kb: r.kb.id, index: r.index });
            noted.push({
              id: rule.id + ':' + r.kb.name, ruleId: rule.id, name: r.kb.name, also: [],
              level: ilv.level, levelTxt: ilv.levelTxt, why: interp(ilv.why, nctx),
              tags: ilv.tags || [], steps: buildSteps(rule, ctx, r, [], nctx, ilv),
              link: rule.link || null,
              kb: r.kb,
              srcItems: uniq((rule.sources || []).concat([r.kb.id + '（' + r.kb.source + '）']))
            });
          });
          return;
        }
        var primary = pickPrimary(items);
        var also = items.filter(function (r) { return r !== primary; });
        var drv = drivingAllergen(rule, ctx);
        var customName = hit.ints && hit.ints.length ? hit.ints[0].name : '';
        var allergenLabel = drv ? drv.label : (rule.when && rule.when.customMatch ? customName : ctx.base.allergen);
        var fctx = Object.assign({}, ctx.base, {
          name: primary.kb.name, kb: primary.kb.id, index: primary.index,
          allergen: allergenLabel
        });
        var f = {
          id: rule.id, ruleId: rule.id, name: primary.kb.name, also: also.map(function (r) { return r.kb.name; }),
          level: ilv.level, levelTxt: ilv.levelTxt, why: interp(ilv.why, fctx),
          tags: ilv.tags || [], steps: buildSteps(rule, ctx, primary, also, fctx, ilv),
          link: rule.link || null,
          kb: primary.kb,
          srcItems: uniq((rule.sources || []).concat([primary.kb.id + '（' + primary.kb.source + '）']))
        };
        f.prescription = buildPrescription(f, rule);
        findings.push(f);
      });

      // 含量区间推断（配料表数学引擎）
      var ranges = inferRanges(ctx, { maxItems: 8 });
      // 单次实际摄入量分析（供不确定性判定与结论使用）
      var consumption = analyzeConsumption(ctx);
      var consistency = checkConsistency(ctx, ranges);
      var inferTarget = input.inferIngredient ||
        (findings.length ? findings[0].name : null);
      var inference = inferTarget ? rangeOf(ranges, inferTarget) : null;

      // 不确定性引擎
      var uncertainties = [];
      config.uncertainty.forEach(function (u) {
        var w = u.when || {}, hit = false;
        if (has(w, 'blur')) hit = quality.blur === true;
        else if (has(w, 'glare')) hit = quality.glare === true;
        else if (has(w, 'smallText')) hit = quality.smallText === true;
        else if (has(w, 'hasFolded')) hit = ctx.folded.length > 0;
        else if (has(w, 'noAllergenAdvisory')) hit = ctx.hasAllergenAdvisory === false && ctx.hasAllergenInterest;
        else if (has(w, 'hasConflict')) hit = ctx.conflicts.length > 0;
        else if (has(w, 'nutritionBasis')) hit = !!nutrition && nutrition.basis === w.nutritionBasis;
        else if (has(w, 'kbMissing')) hit = ctx.missing.length > 0;
        else if (has(w, 'hasInference')) hit = !!inference;
        else if (has(w, 'hasEmptyRange')) hit = consistency.issues.length > 0;
        else if (has(w, 'hasWeakConstraint')) hit = ranges.some(function (r) { return r.strength === '弱'; });
        else if (has(w, 'hasUnlistedSource')) hit = consistency.unlisted.length > 0;
        else if (has(w, 'noIntakeSet')) hit = consumption.length > 0 && consumption.every(function (c) { return c.assumed; });
        if (hit) uncertainties.push(u);
      });

      // 图像门限不通过时，标签类结论与标签类缺失均不成立——标签内容本身不可知
      if (imageFail) {
        findings = findings.filter(function (f) { return f.ruleId === 'R-001'; });
        noted = [];
        uncertainties = uncertainties.filter(function (u) { return u.cat === '图像'; });
        ruleHits = ruleHits.filter(function (h) { return h.rule.id === 'R-001'; });
      }

      // 判定
      var status;
      if (imageFail) status = 'unknown';
      else if (ctx.interests.invalid.length) status = 'unknown';
      else if (ctx.interests.pending.length) status = 'needclarify';
      else if (ctx.interests.invalid.length || !ctx.interests.effective.length) status = 'unknown';
      else status = 'ok';

      var attention = findings.filter(function (f) { return f.level === 'high' || f.level === 'mid'; });
      var unknownFind = findings.filter(function (f) { return f.level === 'unknown'; });
      var verdictLevel = 'unknown';
      if (status === 'ok') {
        if (attention.length) {
          verdictLevel = attention.some(function (f) { return f.level === 'high'; }) ? 'high' : 'mid';
        } else if (noted.length) verdictLevel = 'low';
      }

      var verdictTitle = { high: '高关注', mid: '需关注', low: '未发现需关注项', unknown: '无法确认' }[verdictLevel];
      var verdictSummary = '';
      if (status === 'unknown' && imageFail) {
        verdictSummary = '这张图片的信息不足以支撑可靠判断。我们不会在信息不足时给出安全承诺。';
      } else if (ctx.interests.invalid.length) {
        verdictSummary = '档案中有暂不支持的忌口（' + ctx.interests.invalid.join('、') + '），相关提醒无法生效。请在健康档案中删除或改为配料库收录的完整名称。';
      } else if (status === 'unknown') {
        verdictSummary = '尚未设置关注项，系统无法给出针对你的结论。请先在健康档案中选择你关心的关注项。';
      } else if (status === 'needclarify') {
        verdictSummary = '同一成分对不同关注项意味着完全不同的风险，需要你先做一次细分确认。';
      } else {
        var names = ctx.interests.effective.map(function (i) { return i.name; });
        var parts = [];
        if (attention.length) parts.push(attention.length + ' 项需关注');
        if (uncertainties.length) parts.push(uncertainties.length + ' 项无法确认');
        if (!attention.length && uncertainties.length) {
          parts.push('结论不覆盖这 ' + uncertainties.length + ' 项');
        }
        verdictSummary = '针对你的档案（' + names.join('、') + '）：' +
          (parts.length ? parts.join('，') : '未命中你的关注项') + '。';
      }

      var prescriptionCount = findings.filter(function (f) { return f.prescription; }).length;

      var result = {
        status: status,
        verdict: { level: verdictLevel, title: verdictTitle, summary: verdictSummary },
        findings: findings,
        attention: attention,
        unknownFindings: unknownFind,
        noted: noted,
        uncertainties: uncertainties,
        inference: inference,
        ruleIds: ruleHits.map(function (h) { return h.rule.id; }),
        findingIds: attention.map(function (f) { return f.ruleId; }),
        unknownFindingIds: unknownFind.map(function (f) { return f.ruleId; }),
        uncertaintyIds: uncertainties.map(function (u) { return u.id; }),
        unknownCount: uncertainties.length,
        interests: ctx.interests.effective,
        pendingClarify: ctx.interests.pending,
        missing: ctx.missing.map(function (r) { return r.raw; }),
        ingredients: ctx.resolved,
        hasAllergenAdvisory: ctx.hasAllergenAdvisory,
        folded: ctx.folded,
        conflicts: ctx.conflicts,
        trace: ruleHits.map(function (h) {
          return { rule: h.rule.id, name: h.rule.name, level: h.rule.level, scope: h.scope, items: h.items.map(function (r) { return r.kb ? r.kb.name : r.raw; }) };
        }),
        ranges: ranges,
        consistency: consistency,
        consumption: consumption,
        prescriptionCount: prescriptionCount
      };

      result.evidence = evidenceSufficiency(result);
      result.verdict.evidence = result.evidence;
      result.agentTrace = buildAgentTrace(ctx, result);
      return result;
    }

    // ---------- 购物篮级分析 ----------
    // 单品视角看不到「跨商品携带」的污染路径，这一维度在竞品的产品模型里无法表达。
    function analyzeBasket(items, profile) {
      var res = {
        items: [], matrix: [], carries: [], findings: [], unknowns: []
      };
      if (!items || !items.length) return res;

      var ALLERGENS = [
        { label: '乳制品', tag: '乳蛋白', ids: ['I-02'] },
        { label: '坚果', tag: '坚果', ids: ['I-04'] },
        { label: '麸质', tag: '麸质', ids: ['I-05'] },
        { label: '蛋类', tag: '蛋类', ids: ['I-06'] }
      ];

      items.forEach(function (it) {
        var one = analyze({
          product: it.product, image: it.image, ingredients: it.ingredients,
          nutrition: it.nutrition, hasAllergenAdvisory: it.hasAllergenAdvisory,
          foldedIngredients: it.foldedIngredients, conflicts: it.conflicts,
          profile: profile
        });
        res.items.push({ name: (it.product && it.product.name) || '未命名商品', result: one });

        var row = { name: (it.product && it.product.name) || '未命名商品', cells: {} };
        ALLERGENS.forEach(function (A) {
          var inProfile = one.interests.some(function (i) { return A.ids.indexOf(i.id) >= 0; });
          if (!inProfile) { row.cells[A.label] = { state: 'notInProfile', label: '未关注' }; return; }
          var hit = one.ingredients.filter(function (r) {
            return r.kb && (r.kb.tags || []).indexOf(A.tag) >= 0;
          });
          if (hit.length) {
            row.cells[A.label] = { state: 'direct', label: '直接来源', names: hit.map(function (r) { return r.kb.name; }) };
          } else if (one.folded.length) {
            row.cells[A.label] = { state: 'folded', label: '复合配料未展开' };
          } else if (one.hasAllergenAdvisory === false) {
            row.cells[A.label] = { state: 'unlabeled', label: '未标注' };
          } else {
            row.cells[A.label] = { state: 'advisory', label: '标签提示' };
          }
        });
        res.matrix.push(row);
      });

      // 跨商品携带：篮内一件商品含某致敏原，另一件未标注该致敏原 → 路径成立
      ALLERGENS.forEach(function (A) {
        var direct = res.matrix.filter(function (r) { return r.cells[A.label].state === 'direct'; });
        var unlabeled = res.matrix.filter(function (r) {
          var c = r.cells[A.label];
          return c.state === 'unlabeled' || c.state === 'folded';
        });
        if (!direct.length || !unlabeled.length) return;
        res.carries.push({
          allergen: A.label,
          from: direct.map(function (r) { return r.name; }),
          to: unlabeled.map(function (r) { return r.name; }),
          detail: direct.map(function (r) { return r.name; }).join('、') + ' 直接含' + A.label + '，而 ' +
            unlabeled.map(function (r) { return r.name; }).join('、') + ' 未标注该致敏原' +
            (unlabeled.some(function (r) { return r.cells[A.label].state === 'folded'; }) ? '（含复合配料未展开）' : '') +
            '，同篮存放时交叉污染路径成立。'
        });
      });
      return res;
    }

    return {
      validateCustomInterest: validateCustomInterest,
      analyze: analyze,
      inferContent: function (input, name) { return inferContent({
        resolved: resolveIngredients(input), nutrition: input.nutrition
      }, name); },
      analyzeBasket: analyzeBasket,
      config: config,
      IMAGE_CONF_THRESHOLD: IMAGE_CONF_THRESHOLD
    };
  }

  return { createEngine: createEngine };
});
