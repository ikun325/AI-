/* Nuvia · 本地 OCR（Tesseract.js）
 *
 * 浏览器端从同源目录加载 Worker、WASM 核心和中文语言包。
 * 照片只在当前页面内解码，不发起任何上传请求。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(root); }
  else { root.SACOCR = factory(root); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var workerPromise = null;
  var progressHandler = null;
  var recognitionQueue = Promise.resolve();

  var STATUS = {
    'loading tesseract core': '正在加载本地识别核心',
    'initializing tesseract': '正在初始化本地识别引擎',
    'loading language traineddata': '正在加载中文识别模型',
    'initializing api': '正在准备文字识别',
    'recognizing text': '正在读取包装文字'
  };

  var PHRASES = [
    ['办打', '苏打'],
    ['碳酸所钠', '碳酸氢钠'],
    ['白砂搪', '白砂糖'],
    ['砂搪', '砂糖'],
    ['乳消粉', '乳清粉'],
    ['脱脂乳紛', '脱脂乳粉']
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function normalizeText(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function cleanIngredient(s) {
    return String(s || '')
      .replace(/^[\s|｜·•●○■□◆◇*※]+/, '')
      .replace(/^[①-⑳]\s*/, '')
      .replace(/^[0-9０-９一二三四五六七八九十]+[.、)）:：]\s*/, '')
      .replace(/[\s|｜]+/g, '')
      .replace(/^[：:、,，;；。.]+|[、,，;；。.：:]+$/g, '')
      .replace(/[“”"'‘’]/g, '')
      .trim();
  }

  function validIngredient(s) {
    if (!s || s.length < 1 || s.length > 40) return false;
    if (!/[\u4e00-\u9fffA-Za-z0-9]/.test(s)) return false;
    if (/^(配料|配料表|原料|成分|食品名称|产品名称|产品类型|净含量|规格)$/.test(s)) return false;
    if (/营养成分表|保质期|生产日期|贮存条件|执行标准|生产许可证|企业名称|地址|电话/.test(s)) return false;
    return true;
  }

  function splitTopLevel(text) {
    var out = [];
    var buf = '';
    var depth = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '（' || ch === '(') depth++;
      if (ch === '）' || ch === ')') depth = Math.max(0, depth - 1);
      if (depth === 0 && (/[、,，;；\n]/.test(ch) || /[①-⑳]/.test(ch))) {
        if (buf.trim()) out.push(buf);
        buf = '';
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) out.push(buf);
    return out;
  }

  function editDistance(a, b) {
    a = String(a || '');
    b = String(b || '');
    var prev = [];
    var cur = [];
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (var k = 1; k <= b.length; k++) {
        var cost = a[i - 1] === b[k - 1] ? 0 : 1;
        cur[k] = Math.min(cur[k - 1] + 1, prev[k] + 1, prev[k - 1] + cost);
      }
      prev = cur.slice();
    }
    return prev[b.length];
  }

  function correctPhrase(text) {
    var out = String(text || '');
    PHRASES.forEach(function (pair) { out = out.split(pair[0]).join(pair[1]); });
    return out;
  }

  // 只在知识库词表里做近邻纠错，并要求唯一最优，避免把未知成分硬套成常见词。
  function correctIngredients(items, vocab) {
    var words = Array.from(new Set((vocab || []).map(function (x) { return cleanIngredient(x); })
      .filter(function (x) { return x.length >= 2; })));
    return (items || []).map(function (raw) {
      var item = cleanIngredient(raw);
      if (!item || !words.length) return item;
      if (words.indexOf(item) >= 0) return item;
      var ranked = words.map(function (w) { return { word: w, d: editDistance(item, w) }; })
        .sort(function (a, b) { return a.d - b.d || a.word.length - b.word.length; });
      var best = ranked[0];
      var second = ranked[1];
      if (!best) return item;
      var limit = item.length <= 4 ? 1 : 2;
      var ratio = best.d / Math.max(item.length, best.word.length);
      if (best.d <= limit && ratio <= 0.34 && (!second || second.d > best.d)) return best.word;
      return item;
    });
  }

  function parseLabel(text) {
    var raw = normalizeText(text);
    var flat = raw.replace(/\n+/g, ' ');
    var marker = /(?:配料表|配料|原料|成分)\s*[:：]?/;
    var hit = marker.exec(flat);
    var productName = '';
    var body = flat;

    if (hit) {
      var before = flat.slice(0, hit.index).trim();
      productName = before.split(/[。；;，,]/).map(function (x) { return x.trim(); })
        .filter(Boolean).slice(-1)[0] || '';
      body = flat.slice(hit.index + hit[0].length);
    }

    body = body.split(/营养成分表|营养信息|净含量|规格\s*[:：]|保质期|贮存条件|生产日期|执行标准|食品生产许可证|生产许可证/)[0];
    body = body.replace(/^[\s|｜:：]+/, '');

    var seen = {};
    var ingredients = splitTopLevel(body).map(cleanIngredient).filter(function (x) {
      if (!validIngredient(x)) return false;
      var key = x.replace(/[（）()]/g, '').toLowerCase();
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });

    productName = correctPhrase(productName);
    if (productName.length > 40) productName = productName.slice(0, 40);
    return {
      productName: productName || '拍照识别的产品',
      ingredients: ingredients,
      normalizedText: raw
    };
  }

  function describeProgress(msg) {
    if (!msg) return '';
    if (msg.status === 'recognizing text') {
      return STATUS[msg.status] + ' ' + Math.round((msg.progress || 0) * 100) + '%';
    }
    return STATUS[msg.status] || msg.status || '';
  }

  function resolveAssets(opts) {
    opts = opts || {};
    if (opts.assetBase && opts.langPath) {
      return { assetBase: opts.assetBase, langPath: opts.langPath };
    }
    if (typeof document === 'undefined' || !document.baseURI) {
      return {
        assetBase: opts.assetBase || 'vendor/tesseract/',
        langPath: opts.langPath || 'lang/'
      };
    }
    return {
      assetBase: opts.assetBase || new URL('vendor/tesseract/', document.baseURI).href,
      langPath: opts.langPath || new URL('lang/', document.baseURI).href
    };
  }

  function getWorker(opts) {
    if (workerPromise) return workerPromise;
    if (!root.Tesseract || typeof root.Tesseract.createWorker !== 'function') {
      return Promise.reject(new Error('本地 OCR 引擎未加载'));
    }
    var paths = resolveAssets(opts);
    var base = paths.assetBase.replace(/\/?$/, '/');
    var lang = paths.langPath.replace(/\/?$/, '/');
    var workerOpts = {
      workerPath: base + 'worker.min.js',
      corePath: base + 'tesseract-core-lstm.wasm.js',
      langPath: lang,
      logger: function (msg) {
        if (progressHandler) progressHandler(msg, describeProgress(msg));
      }
    };
    workerPromise = root.Tesseract.createWorker('chi_sim', 1, workerOpts).then(function (worker) {
      var params = {
        preserve_interword_spaces: '1',
        user_defined_dpi: '300'
      };
      if (root.Tesseract.PSM && root.Tesseract.PSM.AUTO != null) {
        params.tessedit_pageseg_mode = root.Tesseract.PSM.AUTO;
      }
      return worker.setParameters(params).then(function () { return worker; });
    }).catch(function (err) {
      workerPromise = null;
      throw err;
    });
    return workerPromise;
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('照片解码失败')); };
      img.src = src;
    });
  }

  // 放大低分辨率照片并转为灰度、适度提对比，改善手机照片中的小字识别。
  function preprocess(dataUrl) {
    if (typeof document === 'undefined') return Promise.resolve(dataUrl);
    return loadImage(dataUrl).then(function (img) {
      var w = img.naturalWidth || img.width;
      var h = img.naturalHeight || img.height;
      if (!w || !h) throw new Error('照片尺寸无效');
      var scale = Math.min(2.2, Math.max(1, 1200 / Math.min(w, h)));
      if (Math.max(w, h) * scale > 2400) scale = Math.max(1, 2400 / Math.max(w, h));
      var tw = Math.max(1, Math.round(w * scale));
      var th = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, tw, th);
      var image = ctx.getImageData(0, 0, tw, th);
      var d = image.data;
      for (var i = 0; i < d.length; i += 4) {
        var gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        var adjusted = clamp((gray - 128) * 1.16 + 128, 0, 255);
        d[i] = d[i + 1] = d[i + 2] = adjusted;
      }
      ctx.putImageData(image, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.92);
    });
  }

  function recognizeNow(dataUrl, opts) {
    opts = opts || {};
    progressHandler = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    return getWorker(opts).then(function (worker) {
      var mode = [3, 6, 7, 11].indexOf(opts.pageSegMode) >= 0 ? opts.pageSegMode : 3;
      return worker.setParameters({ tessedit_pageseg_mode: String(mode) }).then(function () {
        return preprocess(dataUrl).catch(function () { return dataUrl; }).then(function (prepared) {
          return worker.recognize(prepared);
        });
      });
    }).then(function (result) {
      var data = result && result.data ? result.data : {};
      var parsed = parseLabel(data.text);
      return {
        ok: parsed.ingredients.length > 0,
        rawText: data.text || "",
        text: parsed.normalizedText,
        ingredients: parsed.ingredients,
        productName: parsed.productName,
        confidence: clamp(Math.round(Number(data.confidence) || 0), 0, 100),
        engine: 'tesseract-local'
      };
    }).finally(function () {
      progressHandler = null;
    });
  }

  function recognize(dataUrl, opts) {
    var run = function () { return recognizeNow(dataUrl, opts); };
    var task = recognitionQueue.then(run, run);
    recognitionQueue = task.catch(function () {});
    return task;
  }

  function terminate() {
    var p = workerPromise;
    workerPromise = null;
    return p ? p.then(function (w) { return w.terminate(); }).catch(function () { }) : Promise.resolve();
  }

  return {
    available: function () { return !!(root.Tesseract && root.Tesseract.createWorker); },
    parseLabel: parseLabel,
    splitTopLevel: splitTopLevel,
    normalizeText: normalizeText,
    correctPhrase: correctPhrase,
    correctIngredients: correctIngredients,
    editDistance: editDistance,
    recognize: recognize,
    preprocess: preprocess,
    terminate: terminate,
    workerOptions: resolveAssets
  };
});
