"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { accountService } = require("./server-lib/accounts");
const { mailService } = require("./server-lib/mail");
const {
  createServer: createOriginalApi,
} = require("./server-lib/original/server");
const { attachRealtimeRelay } = require("./server-lib/realtime-relay");
const { createCloudAccess } = require("./server-lib/cloud-access");

const root = __dirname;
const hosted = process.env.NUVIA_DEPLOYED === "1";
const publicAi = hosted && process.env.NUVIA_PUBLIC_AI === "1";
const port = Number(process.env.PORT || process.env.NUVIA_PREVIEW_PORT || 8788);
const privateDir = path.resolve(process.env.NUVIA_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(root, "private"));
const cloudAccess = hosted ? createCloudAccess(process.env.NUVIA_ACCESS_CODE) : null;
if (hosted && process.env.RAILWAY_PUBLIC_DOMAIN) {
  const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
  process.env.NUVIA_HOSTS = [process.env.NUVIA_HOSTS, domain].filter(Boolean).join(",");
  process.env.NUVIA_ORIGINS = [process.env.NUVIA_ORIGINS, "https://" + domain].filter(Boolean).join(",");
}
const accounts = accountService({
  store: path.join(privateDir, "accounts.json"),
});
const mail = mailService();
const modelFile = path.join(privateDir, "llm.config.json");
const zhipuBackupFile = path.join(privateDir, "llm.config.zhipu.backup.json");
const dashscopeBackupFile = path.join(
  privateDir,
  "llm.config.dashscope.backup.json",
);

const LLM_PRESETS = {
  dashscope: {
    label: "阿里云百炼（通义千问）",
    provider: "openai-compatible",
    endpoint:
      "https://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
    model: "qwen3.8-flash",
    realtimeEndpoint:
      "wss://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime",
    realtimeModel: "qwen3.8-omni-flash-realtime",
    voice: "Cherry",
  },
  zhipu: {
    label: "智谱 GLM（原配置）",
    provider: "openai-compatible",
    endpoint: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4.6v-flash",
    realtimeEndpoint: "",
    realtimeModel: "",
    voice: "",
  },
};

function readJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

function writeJsonPrivate(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
}

function detectPreset(cfg) {
  const explicit = String(cfg?.preset || "").trim();
  if (explicit === "dashscope" || explicit === "zhipu") return explicit;
  const ep = String(cfg?.endpoint || "").toLowerCase();
  if (ep.includes("dashscope") || ep.includes("aliyuncs.com"))
    return "dashscope";
  if (ep.includes("bigmodel.cn")) return "zhipu";
  return "custom";
}

function maskKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "****" + s.slice(-2);
  return s.slice(0, 4) + "****" + s.slice(-4);
}

function hostOf(endpoint) {
  try {
    return new URL(String(endpoint || "")).host;
  } catch {
    return "";
  }
}

function normalizeStoredConfig(raw) {
  const cfg = raw && typeof raw === "object" ? { ...raw } : {};
  const preset = detectPreset(cfg);
  const base = LLM_PRESETS[preset] || {};
  const endpoint = String(cfg.endpoint || base.endpoint || "").trim();
  const model = String(cfg.model || base.model || "").trim();
  const apiKey = String(cfg.apiKey || "").trim();
  const realtimeEndpoint = String(
    cfg.realtimeEndpoint != null
      ? cfg.realtimeEndpoint
      : base.realtimeEndpoint || "",
  ).trim();
  const realtimeModel = String(
    cfg.realtimeModel != null ? cfg.realtimeModel : base.realtimeModel || "",
  ).trim();
  const voice = String(
    cfg.voice != null ? cfg.voice : base.voice || "",
  ).trim();
  return {
    enabled: Boolean(apiKey && endpoint && model),
    provider: "openai-compatible",
    preset,
    endpoint,
    apiKey,
    model,
    realtimeEndpoint,
    realtimeModel,
    voice: voice || (preset === "dashscope" ? "Cherry" : ""),
    privacyMode: "cloud-ok",
    timeoutMs: Number(cfg.timeoutMs) > 0 ? Number(cfg.timeoutMs) : 25000,
  };
}

let modelConfig = normalizeStoredConfig(
  hosted ? JSON.parse(process.env.NUVIA_MODEL_CONFIG || "{}") : readJsonSafe(modelFile) || {},
);
if (hosted && !modelConfig.enabled) {
  throw new Error("Configure the server-side AI model before enabling deployment.");
}
let originalApi = createOriginalApi(modelConfig, undefined, mail, accounts);

function reloadModelConfig(nextConfig) {
  modelConfig = normalizeStoredConfig(nextConfig);
  originalApi = createOriginalApi(modelConfig, undefined, mail, accounts);
}

function buildStatus(cfg = modelConfig) {
  const preset = detectPreset(cfg);
  const enabled = Boolean(cfg.apiKey && cfg.endpoint && cfg.model);
  const realtimeReady = Boolean(
    cfg.apiKey && cfg.realtimeEndpoint && cfg.realtimeModel,
  );
  return {
    enabled,
    service: enabled ? hostOf(cfg.endpoint) : "",
    preset,
    presetLabel: LLM_PRESETS[preset]?.label || "自定义 OpenAI 兼容服务",
    model: cfg.model || "",
    realtimeReady,
    realtimeModel: realtimeReady ? cfg.realtimeModel : "",
    voice: cfg.voice || "Cherry",
  };
}

function buildMaskedConfig(cfg = modelConfig) {
  const preset = detectPreset(cfg);
  const zhipuBak = readJsonSafe(zhipuBackupFile);
  const dashBak = readJsonSafe(dashscopeBackupFile);
  return {
    preset,
    endpoint: cfg.endpoint || "",
    model: cfg.model || "",
    realtimeEndpoint: cfg.realtimeEndpoint || "",
    realtimeModel: cfg.realtimeModel || "",
    voice: cfg.voice || "Cherry",
    hasKey: Boolean(cfg.apiKey),
    keyMask: maskKey(cfg.apiKey),
    hasZhipuBackup: Boolean(zhipuBak?.apiKey),
    hasDashscopeBackup: Boolean(dashBak?.apiKey),
    presets: LLM_PRESETS,
  };
}

function readJsonBody(request, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("请求体过大"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("请求 JSON 格式无效"));
      }
    });
    request.on("error", () => reject(new Error("读取请求失败")));
  });
}

function validateUrl(urlText, protocols) {
  if (!urlText) return true;
  try {
    const parsed = new URL(urlText);
    return protocols.includes(parsed.protocol);
  } catch {
    return false;
  }
}

function resolveKeyForPreset(preset, submittedKey) {
  const clean = String(submittedKey || "").trim();
  if (clean) return clean;
  if (detectPreset(modelConfig) === preset && modelConfig.apiKey) {
    return modelConfig.apiKey;
  }
  if (preset === "zhipu") {
    const bak = readJsonSafe(zhipuBackupFile);
    if (bak?.apiKey) return String(bak.apiKey).trim();
  }
  if (preset === "dashscope") {
    const bak = readJsonSafe(dashscopeBackupFile);
    if (bak?.apiKey) return String(bak.apiKey).trim();
  }
  return "";
}

const publicFiles = new Set([
  "index.html",
  "style.css",
  "brand.css",
  "app.js",
  "manifest.json",
  "sw.js",
]);
const publicDirectories = ["assets/", "integration/", "vendor/", "lang/"];
const mime = {
  html: "text/html; charset=utf-8",
  json: "application/json; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  woff2: "font/woff2",
  wasm: "application/wasm",
  gz: "application/gzip",
  txt: "text/plain; charset=utf-8",
};

const server = http.createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  const json = (status, data) => {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify(data));
  };
  if (request.method === "GET" && request.url === "/api/health")
    return json(200, { ok: true });
  const host = request.headers.host;
  const extraHosts = (process.env.NUVIA_HOSTS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const extraOrigins = (process.env.NUVIA_ORIGINS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const allowedHosts = new Set([
    "127.0.0.1:" + port,
    "localhost:" + port,
    ...extraHosts,
  ]);
  if (!allowedHosts.has(host)) return json(403, { ok: false });
  const origin = request.headers.origin;
  const allowedOrigins = new Set([
    "http://" + host,
    "https://" + host,
    ...extraOrigins,
  ]);
  if (origin && !allowedOrigins.has(origin)) return json(403, { ok: false });
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    response.setHeader("Access-Control-Max-Age", "86400");
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }
  let route;
  try {
    route = decodeURIComponent(new URL(request.url, "http://" + host).pathname);
  } catch {
    return json(400, { ok: false });
  }

  if (cloudAccess) {
    const unlocked = cloudAccess.authorized(request);
    const aiOriginAllowed = publicAi && Boolean(origin && allowedOrigins.has(origin));
    if (route === "/api/access" && request.method === "POST") {
      if (!origin || !allowedOrigins.has(origin))
        return json(403, { ok: false, message: "请从 Nuvia 页面开启 AI。" });
      if (!cloudAccess.canTryCode())
        return json(429, { ok: false, message: "尝试次数过多，请稍后再试。" });
      try {
        const data = await readJsonBody(request, 2048);
        const cookie = cloudAccess.startSession(data?.code);
        if (!cookie) return json(401, { ok: false, message: "体验码不正确。" });
        response.setHeader("Set-Cookie", cookie);
        return json(200, { ok: true });
      } catch {
        return json(400, { ok: false, message: "请重新输入体验码。" });
      }
    }

    if (route === "/api/status" && request.method === "GET") {
      return json(200, (unlocked || publicAi)
        ? { ...buildStatus(), managed: true, accessRequired: false }
        : { enabled: false, realtimeReady: false, managed: true, accessRequired: true });
    }

    if (route === "/api/llm/config" || route === "/api/llm/test")
      return json(403, { ok: false, message: "网页版的模型由服务端配置。" });

    const isAiRoute = cloudAccess.isMetered(route);
    if (cloudAccess.isProtected(route, request.method) && !unlocked && !(isAiRoute && aiOriginAllowed))
      return json(401, { ok: false, message: "请先在 AI 页面输入体验码。" });

    if (isAiRoute && request.method === "POST" && !cloudAccess.allowText())
      return json(429, { ok: false, message: "AI 正在忙，请稍后再试。" });
  }
  if (route === "/api/status" && request.method === "GET") {
    return json(200, buildStatus());
  }

  if (route === "/api/llm/config" && request.method === "GET") {
    return json(200, {
      ok: true,
      config: buildMaskedConfig(),
      status: buildStatus(),
    });
  }

  if (route === "/api/llm/config" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const preset = ["dashscope", "zhipu", "custom"].includes(body.preset)
        ? body.preset
        : detectPreset(body);
      const defaults = LLM_PRESETS[preset] || {};
      const endpoint = String(
        body.endpoint != null ? body.endpoint : defaults.endpoint || "",
      ).trim();
      const model = String(
        body.model != null ? body.model : defaults.model || "",
      )
        .trim()
        .slice(0, 100);
      const realtimeEndpoint = String(
        body.realtimeEndpoint != null
          ? body.realtimeEndpoint
          : defaults.realtimeEndpoint || "",
      ).trim();
      const realtimeModel = String(
        body.realtimeModel != null
          ? body.realtimeModel
          : defaults.realtimeModel || "",
      )
        .trim()
        .slice(0, 100);
      const voice = String(
        body.voice != null ? body.voice : defaults.voice || "",
      )
        .trim()
        .slice(0, 40);

      if (!endpoint || !validateUrl(endpoint, ["https:", "http:"])) {
        return json(400, { ok: false, message: "接口地址格式无效" });
      }
      if (!model) {
        return json(400, { ok: false, message: "请填写视觉/对话模型名称" });
      }
      if (realtimeEndpoint && !validateUrl(realtimeEndpoint, ["wss:", "ws:"])) {
        return json(400, {
          ok: false,
          message: "实时 WebSocket 地址须以 wss:// 开头",
        });
      }

      const apiKey = resolveKeyForPreset(preset, body.apiKey);
      const next = normalizeStoredConfig({
        preset,
        endpoint,
        model,
        apiKey,
        realtimeEndpoint,
        realtimeModel,
        voice,
      });

      writeJsonPrivate(modelFile, next);
      if (preset === "dashscope" && next.apiKey) {
        writeJsonPrivate(dashscopeBackupFile, next);
      } else if (preset === "zhipu" && next.apiKey) {
        writeJsonPrivate(zhipuBackupFile, next);
      }
      reloadModelConfig(next);

      return json(200, {
        ok: true,
        config: buildMaskedConfig(),
        status: buildStatus(),
      });
    } catch (error) {
      return json(400, { ok: false, message: error.message || "保存配置失败" });
    }
  }

  if (route === "/api/llm/test" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const preset = ["dashscope", "zhipu", "custom"].includes(body.preset)
        ? body.preset
        : detectPreset(body.endpoint ? body : modelConfig);
      const defaults = LLM_PRESETS[preset] || {};
      const endpoint = String(
        body.endpoint || modelConfig.endpoint || defaults.endpoint || "",
      )
        .trim()
        .replace(/\/+$/, "");
      const model = String(
        body.model || modelConfig.model || defaults.model || "",
      ).trim();
      const apiKey = resolveKeyForPreset(preset, body.apiKey);

      if (!endpoint || !validateUrl(endpoint, ["https:", "http:"])) {
        return json(400, { ok: false, message: "接口地址格式无效" });
      }
      if (!model) {
        return json(400, { ok: false, message: "模型名称不能为空" });
      }
      if (!apiKey) {
        return json(400, {
          ok: false,
          message: "请先粘贴阿里云百炼 API Key（sk-...）",
        });
      }

      const started = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 14000);
      try {
        const payload = {
          model,
          temperature: 0,
          max_tokens: 16,
          messages: [{ role: "user", content: "请只回复OK" }],
        };
        if (/glm-4\.[56]/i.test(model)) payload.thinking = { type: "disabled" };
        const res = await fetch(endpoint + "/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + apiKey,
          },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        const rawText = await res.text();
        if (!res.ok) {
          let detail = rawText.slice(0, 180);
          try {
            const parsedErr = JSON.parse(rawText);
            detail =
              parsedErr?.error?.message ||
              parsedErr?.message ||
              parsedErr?.code ||
              detail;
          } catch {}
          return json(200, {
            ok: false,
            latencyMs: Date.now() - started,
            message: `连接失败（HTTP ${res.status}）：${detail}`,
          });
        }
        const parsed = JSON.parse(rawText);
        const reply = String(
          parsed?.choices?.[0]?.message?.content || "OK",
        ).slice(0, 80);
        return json(200, {
          ok: true,
          latencyMs: Date.now() - started,
          service: hostOf(endpoint),
          model,
          reply,
        });
      } catch (err) {
        clearTimeout(timer);
        return json(200, {
          ok: false,
          latencyMs: Date.now() - started,
          message:
            err.name === "AbortError"
              ? "连接超时（14 秒），请检查网络或地域接口地址"
              : "网络请求失败：" + (err.message || ""),
        });
      }
    } catch (error) {
      return json(400, { ok: false, message: error.message || "测试失败" });
    }
  }

  if (route.startsWith("/api/")) {
    originalApi.emit("request", request, response);
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD")
    return json(405, { ok: false });

  const relative = route === "/" ? "index.html" : route.slice(1);
  if (
    relative.includes("\0") ||
    relative.includes("\\") ||
    relative.split("/").includes("..")
  )
    return json(403, { ok: false });
  if (
    !publicFiles.has(relative) &&
    !publicDirectories.some((directory) => relative.startsWith(directory))
  )
    return json(404, { ok: false });
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) return json(403, { ok: false });
  fs.readFile(file, (error, bytes) => {
    if (error) return json(404, { ok: false });
    const extension = path.extname(file).slice(1);
    const headers = {
      "Content-Type": mime[extension] || "application/octet-stream",
    };
    if (relative.startsWith("assets/") || relative.startsWith("vendor/")) {
      headers["Cache-Control"] = "public, max-age=86400";
    }
    const compressible = new Set(["html", "json", "css", "js", "svg", "txt"]);
    const acceptGzip = /\bgzip\b/i.test(
      String(request.headers["accept-encoding"] || ""),
    );
    if (
      request.method !== "HEAD" &&
      acceptGzip &&
      compressible.has(extension) &&
      bytes.length > 1024
    ) {
      zlib.gzip(bytes, { level: 6 }, (gzErr, zipped) => {
        if (gzErr) {
          response.writeHead(200, headers);
          response.end(bytes);
          return;
        }
        headers["Content-Encoding"] = "gzip";
        headers["Vary"] = "Accept-Encoding";
        response.writeHead(200, headers);
        response.end(zipped);
      });
      return;
    }
    response.writeHead(200, headers);
    response.end(request.method === "HEAD" ? undefined : bytes);
  });
});

attachRealtimeRelay(server, {
  port,
  getConfig: () => modelConfig,
  cloudAccess,
  publicAi,
});

const bindHost = process.env.NUVIA_BIND || (hosted ? "0.0.0.0" : "127.0.0.1");
server.listen(port, bindHost, () => {
  console.log(`Nuvia independent preview http://${bindHost}:${port}`);
});
