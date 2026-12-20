// 本地 OCR 与模型转录共用同一解析器。只取明确标示的每百克数值，忽略 NRV 百分比。
(function(root) {
  'use strict';
  const fields = [
    ['sugar','糖','g',100], ['sodium','钠','mg',100000],
    ['protein','蛋白质','g',100], ['fat','脂肪','g',100],
    ['carb','碳水化合物','g',100], ['energy','能量','kJ',10000]
  ];
  function parse(text) {
    if (typeof text !== 'string' || text.length > 3000) return null;
    const lines = text.normalize('NFKC').replace(/[ \t|]/g,'').split(/[\r\n;；]+/);
    const header = lines.filter(x=>/(?:每)?100(?:克|g)(?![a-z])/i.test(x) && !/^.*[糖钠肪质]100/.test(x));
    if (header.length !== 1 || /每份|每包|每袋|100(?:毫升|ml)|每\d+(?:克|g)\//i.test(lines.join('\n'))) return null;
    const values = {};
    for (const [key,name,unit,max] of fields) {
      const pattern = new RegExp('^(?:其中:?)?[-—·]*'+name+':?([0-9]+(?:[.][0-9]+)?)(毫克|克|千焦|mg|g|kj)(?:[0-9.]+%)?$','i');
      for (const line of lines) {
        const match = line.match(pattern);
        if (!match) continue;
        const u = match[2].toLowerCase(), v = Number(match[1]);
        const actual = ({'毫克':'mg','克':'g','千焦':'kj'})[u] || u;
        if (actual !== unit.toLowerCase() || v>max || (key in values && values[key]!==v)) return null;
        values[key]=v;
      }
    }
    if (!Object.keys(values).length || values.sugar>values.carb) return null;
    return {ok:true, basis:'per100g', values, text};
  }
  const api = {parse,fields};
  if (typeof module==='object' && module.exports) module.exports=api;
  else root.SACNutrition=api;
})(globalThis);
