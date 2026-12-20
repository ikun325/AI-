"use strict";
const SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = `nuvia-illustration-shell-${SCOPE.pathname}-`;
const CACHE = `${CACHE_PREFIX}v60`;
const SHELL = [
  "./assets/nuvia-icon-192.png",
  "./assets/nuvia-icon-512.png",
  "./",
  "./index.html",
  "./style.css",
  "./brand.css",
  "./app.js",
  "./manifest.json",
  "./integration/食安查-编排.js",
  "./integration/开场.js",
  "./integration/食安查-图像分析.js",
  "./integration/开场.css",
  "./integration/ui.js",
  "./integration/electric-logo.bundle.js",
  "./integration/home-doodles.js",
  "./integration/detail-experience.js",
  "./integration/health-profile.js",
  "./integration/食安查-条码.js",
  "./integration/runtime.js",
  "./integration/realtime.js",
  "./integration/食安查-Agent.js",
  "./integration/features.js",
  "./integration/食安查-营养表.js",
  "./integration/食安查-会话.js",
  "./integration/食安查-本地OCR.js",
  "./integration/食安查-缺口判定.js",
  "./integration/config.js",
  "./integration/sourced-catalog.js",
  "./integration/food-catalog.js",
  "./integration/foods-off.js",
  "./integration/cn-barcodes.js",
  "./integration/食安查-规则引擎.js",
  "./integration/食安查-工具.js",
  "./integration/食安查-标准引用.js",
  "./assets/nunito.woff2",
  "./assets/nuvia.svg",
  "./assets/biscuit-illustration.svg",
  "./assets/jar-illustration.svg",
  "./assets/nuvia-blue.svg",
  "./assets/nuvia-white.svg",
  "./assets/nuvia-on-blue.svg",
  "./assets/notosanssc.woff2",
  "./assets/nut-illustration.svg",
  "./assets/milk-illustration.svg",
  "./assets/drink-illustration.svg",
  "./vendor/html5-qrcode/html5-qrcode.min.js",
];
const LAZY_SHELL = new Set([
  "./lang/chi_sim.traineddata.gz",
  "./vendor/tesseract/tesseract.min.js",
  "./vendor/tesseract/worker.min.js",
  "./vendor/tesseract/tesseract-core-lstm.wasm",
  "./vendor/tesseract/tesseract-core-lstm.wasm.js",
]);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith(CACHE_PREFIX) ||
                  (SCOPE.pathname === "/" && /^nuvia-illustration-shell-v\d+$/.test(key))) &&
                key !== CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(SCOPE.pathname)
  )
    return;
  let resource;
  try {
    resource = decodeURIComponent(url.pathname.slice(SCOPE.pathname.length));
  } catch {
    return;
  }
  const path = "./" + resource;
  const isPage = request.mode === "navigate" && (path === "./" || path === "./index.html");
  const isShell = SHELL.includes(path) || LAZY_SHELL.has(path);
  const cacheKey = new URL(isPage ? "./index.html" : path, SCOPE).href;
  if (!isPage && !isShell) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          event.waitUntil(
            caches.open(CACHE).then((cache) => cache.put(cacheKey, clone)),
          );
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE);
        return (
          (await cache.match(cacheKey)) ||
          Response.error()
        );
      }),
  );
});
