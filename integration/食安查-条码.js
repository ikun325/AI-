/* Nuvia · 本地条码扫描
 *
 * 浏览器端优先使用内置 Html5Qrcode 解码，摄像头视频与解码都在本机完成。
 * 条码本身只返回一串编号；产品对应关系来自条码库，不虚构外部商品数据。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(root); }
  else { root.SACBarcode = factory(root); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var activeScanner = null;
  var activeToken = null;
  var sessionSeq = 0;

  var PRODUCT_MAP = Object.create(null);

  function configure(products) {
    Object.keys(products || {}).forEach(function (code) {
      var item = products[code];
      if (!item || !item.name || !item.ingredients) return;
      PRODUCT_MAP[code] = item;
    });
    return PRODUCT_MAP;
  }

  function normalizeCode(text) {
    var raw = String(text || '');
    var gs1 = raw.match(/(?:^\(01\)|\/01\/|^01)(\d{14})(?:$|[/?#(])/);
    if (gs1) return gs1[1];
    var ean = raw.match(/\b[0-9]{8,14}\b/);
    if (ean) return ean[0];
    var code = raw.replace(/[^0-9A-Za-z]/g, '');
    return code.length >= 6 && code.length <= 64 ? code : '';
  }

  function lookup(text) {
    var code = normalizeCode(text);
    if (!code || !PRODUCT_MAP[code]) return null;
    var hit = PRODUCT_MAP[code];
    if (hit.sample) return { code: code, sample: hit.sample, product: hit };
    return { code: code, product: hit };
  }

  function available() {
    return !!(root.Html5Qrcode && typeof root.Html5Qrcode === 'function');
  }

  function createScanner(elementId) {
    return new root.Html5Qrcode(elementId, { verbose: false });
  }

  function start(elementId, onDecoded, onError) {
    if (!available()) return Promise.reject(new Error('条码识别引擎未加载'));
    if (!document.getElementById(elementId)) return Promise.reject(new Error('扫码区域不存在'));
    stop();
    var scanner = createScanner(elementId);
    var token = ++sessionSeq;
    activeScanner = scanner;
    activeToken = token;
    // 界面一进来就要能看到扫描线，先摆上。
    restoreScanLine(elementId);
    var formats = null;
    if (root.Html5QrcodeSupportedFormats) {
      formats = [
        root.Html5QrcodeSupportedFormats.QR_CODE,
        root.Html5QrcodeSupportedFormats.EAN_13,
        root.Html5QrcodeSupportedFormats.EAN_8,
        root.Html5QrcodeSupportedFormats.UPC_A,
        root.Html5QrcodeSupportedFormats.UPC_E,
        root.Html5QrcodeSupportedFormats.CODE_128,
        root.Html5QrcodeSupportedFormats.CODE_39,
        root.Html5QrcodeSupportedFormats.ITF
      ];
    }
    // 商品条码是横长条，不是正方形。识别区域按条码比例取宽扁矩形，
    // 比例与界面上那个引导框一致（宽 84%、高 32%），否则「框在哪、扫哪」会对不上。
    // 区域尺寸从实际元素量出来，手机屏幕窄一点也不会溢出。
    var box = document.getElementById(elementId);
    var boxW = box && box.clientWidth ? box.clientWidth : 360;
    var boxH = box && box.clientHeight ? box.clientHeight : 280;
    var qw = Math.max(160, Math.min(boxW, Math.round(boxW * 0.84)));
    var qh = Math.max(56, Math.min(boxH, Math.round(boxH * 0.32)));
    var config = {
      fps: 10,
      qrbox: { width: qw, height: qh },
      // 视频比例对齐容器，避免画面被裁切后引导框与实际像素错位
      aspectRatio: boxH ? Number((boxW / boxH).toFixed(2)) : 1.0,
      disableFlip: false,
      experimentalFeatures: { useBarCodeDetectorIfSupported: false }
    };
    if (formats) config.formatsToSupport = formats;
    return scanner.start(
      { facingMode: 'environment' },
      config,
      function (decodedText) {
        if (activeToken === token) onDecoded(decodedText);
      },
      function (err) {
        if (onError) onError(err);
      }
    ).then(function () {
      // 解码器会重建容器内容，容器里的扫描线会被一并清掉，这里补回来。
      restoreScanLine(elementId);
      if (activeToken !== token) {
        return scanner.stop().catch(function () { });
      }
    }).catch(function (err) {
      // 启动失败时解码器同样可能已清空容器，扫描线要补回，否则界面留一片空白。
      restoreScanLine(elementId);
      if (activeToken === token) activeScanner = null;
      throw err;
    });
  }

  // 扫描线是容器里的子节点；解码器一旦接管容器就会清空子节点，因此需要重建。
  function restoreScanLine(elementId) {
    var host = document.getElementById(elementId);
    if (!host || host.querySelector('.bc-scanline')) return;
    var line = document.createElement('div');
    line.className = 'bc-scanline';
    host.appendChild(line);
  }

  function stop() {
    var scanner = activeScanner;
    activeScanner = null;
    activeToken = null;
    if (!scanner) return Promise.resolve();
    return Promise.resolve().then(function () { return scanner.stop(); })
      .then(function () { scanner.clear(); })
      .catch(function () { });
  }

  function scanFile(file, elementId) {
    if (!available()) return Promise.reject(new Error('条码识别引擎未加载'));
    return stop().then(function () {
      var scanner = createScanner(elementId);
      return scanner.scanFileV2(file, false).then(function (result) {
        scanner.clear();
        restoreScanLine(elementId);
        return {
          text: normalizeCode(result.decodedText),
          raw: result.decodedText,
          format: result.result && result.result.format
            ? result.result.format.formatName
            : ''
        };
      }).catch(function (err) {
        scanner.clear();
        throw err;
      });
    });
  }

  return {
    available: available,
    normalizeCode: normalizeCode,
    lookup: lookup,
    configure: configure,
    start: start,
    stop: stop,
    scanFile: scanFile,
    products: PRODUCT_MAP
  };
});
