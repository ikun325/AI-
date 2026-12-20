/* Nuvia · 图像质量分析（A：真拍照）
 *
 * 单一逻辑实现，浏览器与 Node 共用：
 *   浏览器  以 script 标签引入本文件  →  window.SACImage
 *   Node    const img = require('./食安查-图像分析.js')
 *
 * 职责：拿到一张真实拍摄的照片后，用像素本身算出三件事——
 *   1. 清晰度够不够（拉普拉斯方差）
 *   2. 有没有反光过曝（高光像素占比 + 标签区域局部过曝）
 *   3. 亮不亮（平均亮度）
 *
 * 这三个判断直接喂给规则引擎的图像质量门限（R-001 / U-001 / U-002 / U-003），
 * 因此「拍糊了」不再是用户自己勾选出来的状态，而是系统量出来的。
 *
 * 关键设计：
 *   - 核心算法写成纯函数 analyzePixels(data, w, h)，不依赖 canvas，
 *     因此可以在 Node 里用合成像素做回归测试。
 *   - 浏览器侧只负责把照片解码成像素，判定逻辑两边完全一致。
 *   - 全部计算在本机完成，照片不上传。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SACImage = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------- 判定门限（以合成像素回归测试校准） ----------
  var TH = {
    darkBelow: 55,          // 平均亮度低于此 → 过暗
    brightAbove: 235,       // 平均亮度高于此才考虑过亮（白底包装属正常）
    glareRatioAbove: 0.08,  // 全图过曝像素占比
    labelGlareAbove: 0.18,  // 标签区域（上三分之一）局部过曝占比
    blurBelow: 26,          // 拉普拉斯方差低于此 → 失焦
    smallMinSide: 700       // 原图短边小于此 → 字迹可能过小
  };

  function luma(r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; }

  // ==============================================================
  // 核心：像素 → 质量指标
  // ==============================================================
  function analyzePixels(data, width, height, opts) {
    opts = opts || {};
    var minSide = opts.minSide != null ? opts.minSide : Math.min(width, height);

    // 1) 亮度与过曝
    var sum = 0, blown = 0, n = width * height;
    var topEnd = Math.max(1, Math.floor(height / 3));
    var topBlown = 0, topN = 0;
    for (var y = 0; y < height; y++) {
      var rowTop = y < topEnd;
      for (var x = 0; x < width; x++) {
        var i = (y * width + x) * 4;
        var L = luma(data[i], data[i + 1], data[i + 2]);
        sum += L;
        var hot = L >= 248;
        if (hot) blown++;
        if (rowTop) { topN++; if (hot) topBlown++; }
      }
    }
    var brightness = n ? sum / n : 0;
    var glareRatio = n ? blown / n : 0;
    var labelGlare = topN ? topBlown / topN : 0;

    // 2) 清晰度：灰度 + 拉普拉斯方差（对焦模糊会显著压低这个值）
    var gw = width, gh = height;
    var gray = new Float32Array(gw * gh);
    for (var k = 0, p = 0; p < gray.length; p++, k += 4) {
      gray[p] = luma(data[k], data[k + 1], data[k + 2]);
    }
    var lapSum = 0, lapSq = 0, lapN = 0;
    for (var yy = 1; yy < gh - 1; yy++) {
      for (var xx = 1; xx < gw - 1; xx++) {
        var idx = yy * gw + xx;
        var lap = 4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - gw] - gray[idx + gw];
        lapSum += lap; lapSq += lap * lap; lapN++;
      }
    }
    var mean = lapN ? lapSum / lapN : 0;
    var sharpness = lapN ? (lapSq / lapN) - (mean * mean) : 0;

    // 3) 三项判定
    var blur = sharpness < TH.blurBelow;
    // 白纸标签本身可能 90% 以上都是高亮像素；只要文字边缘清晰，就不能仅凭高亮判反光。
    // 真正过曝通常伴随锐度下降，仍会落入下面的 glare 分支。
    var cleanWhiteLabel = glareRatio >= 0.7 && sharpness >= Math.max(80, TH.blurBelow * 3);
    var glare = !cleanWhiteLabel &&
      (glareRatio > TH.glareRatioAbove || labelGlare > TH.labelGlareAbove);
    var smallText = minSide < TH.smallMinSide;
    var tooDark = brightness < TH.darkBelow;
    // 「过亮」必须同时有高光过曝才算：白底包装亮度天然就高，不能因此判为不合格
    var tooBright = !cleanWhiteLabel && brightness > TH.brightAbove && glareRatio > 0.02;

    // 4) 置信度：清晰且不过曝最高，随缺陷递减
    var conf = 0.95;
    if (blur) conf -= 0.42;
    if (glare) conf -= 0.28;
    if (smallText) conf -= 0.16;
    if (tooDark) conf -= 0.12;
    if (tooBright) conf -= 0.12;
    conf = Math.max(0.08, Math.round(conf * 100) / 100);

    var reasons = [];
    if (blur) reasons.push('画面偏糊，文字边缘不锐利');
    if (glare) reasons.push(labelGlare > TH.labelGlareAbove
      ? '标签区域有明显反光，部分字被白光盖住'
      : '画面有高光过曝区域');
    if (smallText) reasons.push('原图分辨率偏低（短边 ' + minSide + 'px），字迹可能过小');
    if (tooDark) reasons.push('整体偏暗（平均亮度 ' + Math.round(brightness) + '）');
    if (tooBright) reasons.push('整体过曝（平均亮度 ' + Math.round(brightness) + '，过曝像素 ' +
      Math.round(glareRatio * 100) + '%）');

    return {
      width: width, height: height,
      brightness: Math.round(brightness),
      glareRatio: Math.round(glareRatio * 1000) / 1000,
      labelGlareRatio: Math.round(labelGlare * 1000) / 1000,
      sharpness: Math.round(sharpness),
      confidence: conf,
      quality: { blur: blur, glare: glare, smallText: smallText },
      passed: !(blur || glare || smallText),
      reasons: reasons,
      thresholds: TH
    };
  }

  // ==============================================================
  // 浏览器侧：File → 像素
  // ==============================================================
  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('读取图片失败')); };
      fr.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片解码失败')); };
      img.src = src;
    });
  }

  // 把照片缩放到指定宽度后取像素；minSide 用原图短边判断字迹大小
  function pixelsFromImage(img, targetW) {
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    var tw = targetW || Math.min(480, w);
    var th = Math.max(1, Math.round(h * tw / w));
    var c = document.createElement('canvas');
    c.width = tw; c.height = th;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, tw, th);
    var d = ctx.getImageData(0, 0, tw, th);
    return { data: d.data, width: tw, height: th, srcW: w, srcH: h };
  }

  // 完整流程：拿到一张真实照片 → 质量结论 + 可展示的数据 URL
  function analyzeFile(file) {
    return readFileAsDataURL(file).then(function (dataUrl) {
      return loadImage(dataUrl).then(function (img) {
        var px = pixelsFromImage(img, 480);
        var m = analyzePixels(px.data, px.width, px.height, { minSide: Math.min(px.srcW, px.srcH) });
        m.dataUrl = dataUrl;
        m.srcWidth = px.srcW; m.srcHeight = px.srcH;
        return m;
      });
    });
  }

  return {
    analyzePixels: analyzePixels,
    analyzeFile: analyzeFile,
    readFileAsDataURL: readFileAsDataURL,
    loadImage: loadImage,
    pixelsFromImage: pixelsFromImage,
    TH: TH
  };
});
