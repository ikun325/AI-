/* Nuvia · 标准引用索引
 *
 * 解决的问题：标准表里列了 11 项标准，但其中 4 项从未被任何规则或知识条目引用。
 * 如果和真正支撑结论的标准并列展示，读者会以为结论依据了新版
 * （实际依据的是 GB 7718-2011），这是答辩环节最容易被问倒的一处。
 *
 * 做法：引用关系从规则与知识条目实时算出来，不手写标记，因此不会过期。
 * 分成四组：
 *   current    当前结论依据的标准 —— 被规则或知识条目引用
 *   pending    新版待实施 —— 尚未被引用，但存在替代关系（提醒未来的版本切换）
 *   superseded 已被替代 —— 已生效的新版取代，且已不再被引用（保留可追溯）
 *   unrelated  已收录但本系统不涉及 —— 既未被引用，也没有替代关系
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACCite = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function splitSources(s) {
    if (!s) return [];
    return String(s).split(/[；;]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function createCitationIndex(cfg) {
    cfg = cfg || {};
    var std = cfg.std || [];
    var rules = cfg.rules || [];
    var kb = cfg.kb || [];

    // 1) 谁引用了哪个标准
    var byCode = {};
    std.forEach(function (s) {
      byCode[s.code] = { code: s.code, std: s, rules: [], kb: [] };
    });
    function hit(code) {
      if (!byCode[code]) return null;
      return byCode[code];
    }
    rules.forEach(function (r) {
      splitSources((r.sources || []).join('；')).forEach(function (src) {
        std.forEach(function (s) {
          if (src.indexOf(s.code) === 0) {           // 前缀匹配：来源串常带「附录 B」这类后缀
            var h = hit(s.code);
            if (h && h.rules.indexOf(r.id) < 0) h.rules.push(r.id);
          }
        });
      });
    });
    kb.forEach(function (k) {
      splitSources(k.source).forEach(function (src) {
        std.forEach(function (s) {
          if (src.indexOf(s.code) >= 0) {
            var h = hit(s.code);
            if (h && h.kb.indexOf(k.id) < 0) h.kb.push(k.id);
          }
        });
      });
    });

    // 2) 替代关系：本条的 note 里写了「替代 XXX」→ 本条是新版；
    //    另一条的 note 里写了「替代 本条」→ 本条是被替代的旧版
    var supersedes = {};     // code -> 替代了谁
    var supersededBy = {};  // code -> 被谁替代
    var isSuperseded = {};  // code -> 是否已被新版取代
    function normCode(x) {
      return String(x || '').replace(/\s+/g, '').replace(/-\s+/g, '-').toUpperCase();
    }
    function resolveCode(text) {
      var target = normCode(text);
      var hitCode = null;
      std.forEach(function (t) {
        if (normCode(t.code) === target) hitCode = t.code;
      });
      return hitCode;
    }
    std.forEach(function (s) {
      // 标准号里的年份可能是 4 位也可能是 5 位（GB 28050-2011），
      // \d{4} 会把 GB 28050 截成 GB 2805，必须贪心匹配整段编号。
      var note = String(s.note || '');
      // 「已由 X 替代」＝本条是旧版，被 X 取代（方向与「替代 X」相反）
      var mOld = note.match(/已由\s*(GB[\s-]*\d{4,6}(?:-\d{1,4})?|GB\/T[\s-]*\d{4,6}(?:-\d{1,4})?)\s*替代/i);
      if (mOld) {
        var oldTarget = resolveCode(mOld[1]);
        if (oldTarget) { supersededBy[s.code] = oldTarget; isSuperseded[s.code] = true; }
        return;
      }
      var m = note.match(/替代\s*(GB[\s-]*\d{4,6}(?:-\d{1,4})?)/i);
      if (m) {
        var target = resolveCode(m[1]);
        if (target) { supersedes[s.code] = target; supersededBy[target] = s.code; }
      }
    });

    // 3) 分组
    var current = [], pending = [], superseded = [], unrelated = [];
    // 「待实施」以实施日期为准：实施日期晚于今天即尚未生效
    var TODAY = new Date();
    function notYetEffective(iso) {
      if (!iso) return false;
      var t = Date.parse(String(iso).replace(/-/g, '/'));
      if (isNaN(t)) return false;
      return t > TODAY.getTime();
    }
    std.forEach(function (s) {
      var h = byCode[s.code] || { rules: [], kb: [] };
      var item = {
        code: s.code, name: s.name, status: s.status,
        issued: s.issued, effective: s.effective, note: s.note,
        transitionNote: s.transitionNote || '',
        rules: h.rules.slice(), kb: h.kb.slice(),
        citedBy: h.rules.length + h.kb.length,
        supersedes: supersedes[s.code] || '',
        supersededBy: supersededBy[s.code] || '',
        verified: !!s.verified,
        verifiedBy: s.verifiedBy || '',
        verifiedAt: s.verifiedAt || '',
        verifiedScope: s.verifiedScope || '',
        openItems: s.openItems || [],
        pendingEffective: notYetEffective(s.effective)
      };
      // 分组依据：先看是否被引用；未被引用时，
      // 按「实施日期是否在未来」区分待实施，而不是按有无替代关系——
      // 新版已生效但本系统暂未采用，属于「不涉及」，不是「待实施」。
      if (item.citedBy > 0) current.push(item);
      else if (item.pendingEffective) pending.push(item);
      else if (isSuperseded[s.code]) superseded.push(item);
      else unrelated.push(item);
    });

    // 4) 自检：声称是「当前依据」的标准，必须真的被引用
    var violations = [];
    current.forEach(function (i) {
      if (!i.citedBy) violations.push({ type: 'uncited_as_current', code: i.code });
    });
    pending.forEach(function (i) {
      if (i.citedBy) violations.push({ type: 'cited_but_pending', code: i.code });
    });
    // 已被新版取代的标准，不得再作为结论依据
    std.forEach(function (s) {
      if (!isSuperseded[s.code]) return;
      var h = byCode[s.code] || { rules: [], kb: [] };
      if (h.rules.length || h.kb.length) {
        violations.push({ type: 'cited_superseded', code: s.code });
      }
    });

    return {
      byCode: byCode,
      current: current,
      pending: pending,
      superseded: superseded,
      unrelated: unrelated,
      violations: violations,
      summary: {
        total: std.length,
        cited: current.length,
        pending: pending.length,
        superseded: superseded.length,
        unrelated: unrelated.length,
        verified: std.filter(function (s) { return s.verified; }).length
      },
      // 给界面用的一句话说明
      noteFor: function (item) {
        if (item.citedBy > 0) {
          var t = item.transitionNote ? ('　' + item.transitionNote) : '';
          return '被 ' + item.rules.length + ' 条规则、' + item.kb.length + ' 条知识条目引用。' + t;
        }
        if (item.supersedes) {
          return '替代 ' + item.supersedes + '；当前结论依据的仍是 ' + item.supersedes + '，本条尚未被任何规则引用。';
        }
        if (item.supersededBy) {
          return '已由 ' + item.supersededBy + ' 取代，本条不再作为结论依据。';
        }
        if (item.supersedes) {
          return '本条为 ' + item.supersedes + ' 的现行版本；本次分析未用到该标准。';
        }
        return '本次分析未用到该标准。';
      }
    };
  }

  return { createCitationIndex: createCitationIndex };
});
