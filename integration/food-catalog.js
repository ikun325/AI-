/* Local barcode identity uses GTIN-14 padding, including UPC-A reported as EAN-13. */
window.NuviaFoodCatalog = (() => {
  function key(code) {
    if (!/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return "";
    const gtin = String(code).padStart(14, "0");
    let sum = 0;
    for (let i = 0; i < gtin.length; i++) sum += Number(gtin[i]) * (i % 2 ? 1 : 3);
    return sum % 10 === 0 ? gtin : "";
  }
  function nameFor(code) {
    const gtin = key(code);
    if (!gtin) return "";
    const names = window.NuviaBarcodeNames;
    if (!names) return "";
    for (const size of [13,14,12,8]) {
      const variant = gtin.slice(-size);
      if (variant.padStart(14, "0") === gtin && names[variant]) return names[variant];
    }
    return "";
  }
  const types = {
    纯牛奶: ["milk","milk"], 饼干: ["biscuit","snack"], 薯片: ["chips","snack"],
    饮用水: ["water","drink"], 茶饮料: ["tea","drink"], 饮品: ["","drink"],
    麻薯: ["mochi","snack"], 糖果: ["candy","snack"], 零食: ["","snack"],
    方便面: ["instant","pantry"], 面条: ["noodles","pantry"],
    食醋: ["vinegar","pantry"], 酱油: ["soy","pantry"],
  };
  const extra = window.NuviaFoodsOFF.map(([code,name,brand,size,kind,ingredients,values,photo]) => {
    const [catalogType,category] = types[kind] || ["","pantry"];
    const art = { drink:"drink", milk:"milk", snack:"biscuit", pantry:"jar" }[category];
    const color = { drink:"soda", milk:"milk", snack:"nut", pantry:"pantry" }[category];
    return {
      id:"off-"+code, code, name, brand, size:size || "规格未提供", kind, category,
      art, color, catalogType, photo, ingredients, source:"Open Food Facts",
      sourceUrl:"https://world.openfoodfacts.org/product/"+code, verified:false,
      input:{
        product:{name,size}, ingredients:window.SACOCR.splitTopLevel(ingredients).map(x=>x.trim()).filter(Boolean),
        nutrition:Object.keys(values).length ? {basis:"per100g",...values} : null,
        hasAllergenAdvisory:/可能含|同线生产|may contain|peut contenir/i.test(ingredients),
      },
    };
  });
  const records = [...window.NuviaCatalog, ...window.NuviaSourcedCatalog, ...extra];
  const index = new Map();
  for (const item of records) {
    const gtin = key(item.code);
    if (gtin && !item.sample) index.set(gtin, item);
  }
  function find(code) {
    const gtin = key(code);
    if (!gtin) return null;
    return products.find(p => p.id.startsWith("custom-") && key(p.code) === gtin) || index.get(gtin);
  }
  return { records, key, find, nameFor, count:index.size };
})();
