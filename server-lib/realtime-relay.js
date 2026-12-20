"use strict";

const crypto = require("node:crypto");
const WebSocket = require("ws");

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME_BYTES = 2 * 1024 * 1024;
const MAX_CONCURRENT = 2;

let activeSessions = 0;

function encodeFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf)
    ? payloadBuf
    : Buffer.from(String(payloadBuf || ""), "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function createServerSocket(socket) {
  let buffer = Buffer.alloc(0);
  let closed = false;
  let fragOpcode = 0;
  let fragChunks = [];
  const handlers = { message: [], close: [] };

  function sendText(text) {
    if (closed || socket.destroyed) return;
    try {
      socket.write(encodeFrame(0x1, Buffer.from(String(text), "utf8")));
    } catch {}
  }

  function close(code = 1000, reason = "") {
    if (closed) return;
    closed = true;
    try {
      const rBuf = Buffer.from(String(reason).slice(0, 120), "utf8");
      const body = Buffer.alloc(2 + rBuf.length);
      body.writeUInt16BE(code, 0);
      rBuf.copy(body, 2);
      if (!socket.destroyed) socket.write(encodeFrame(0x8, body));
      socket.end();
    } catch {}
    handlers.close.forEach((fn) => {
      try {
        fn(code, reason);
      } catch {}
    });
  }

  socket.on("data", (chunk) => {
    if (closed) return;
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buffer.length < 4) return;
        len = buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME_BYTES)) {
          close(1009, "frame too large");
          return;
        }
        len = Number(big);
        offset = 10;
      }
      if (len > MAX_FRAME_BYTES) {
        close(1009, "frame too large");
        return;
      }
      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + len) return;
      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;
      const raw = Buffer.from(buffer.subarray(offset, offset + len));
      buffer = buffer.subarray(offset + len);
      if (maskKey) {
        for (let i = 0; i < raw.length; i++) raw[i] ^= maskKey[i & 3];
      }
      if (opcode === 0x8) {
        close(1000, "client closed");
        return;
      }
      if (opcode === 0x9) {
        if (!socket.destroyed) socket.write(encodeFrame(0xa, raw));
        continue;
      }
      if (opcode === 0xa) continue;
      if (opcode === 0x1 || opcode === 0x2) {
        fragOpcode = opcode;
        fragChunks = [raw];
      } else if (opcode === 0x0 && fragOpcode) {
        fragChunks.push(raw);
      } else {
        continue;
      }
      if (fin) {
        const full = Buffer.concat(fragChunks);
        const op = fragOpcode;
        fragOpcode = 0;
        fragChunks = [];
        if (op === 0x1) {
          const text = full.toString("utf8");
          handlers.message.forEach((fn) => {
            try {
              fn(text);
            } catch {}
          });
        }
      }
    }
  });

  socket.on("error", () => close(1006, "socket error"));
  socket.on("close", () => close(1000, "socket closed"));

  return {
    sendText,
    close,
    on(event, fn) {
      if (handlers[event]) handlers[event].push(fn);
    },
  };
}

function attachRealtimeRelay(server, options) {
  const { port, getConfig } = options;

  server.on("upgrade", (req, socket) => {
    const reject = (status, msg) => {
      try {
        socket.write(
          `HTTP/1.1 ${status} ${msg}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${msg}`,
        );
      } catch {}
      socket.destroy();
    };

    const host = req.headers.host;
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
    if (!allowedHosts.has(host)) {
      return reject(403, "Forbidden Host");
    }
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      "http://" + host,
      "https://" + host,
      ...extraOrigins,
    ]);
    if (origin && !allowedOrigins.has(origin)) {
      return reject(403, "Forbidden Origin");
    }
    const route = String(req.url || "").split("?")[0];
    if (route !== "/api/realtime") {
      return reject(404, "Not Found");
    }
    if (options.cloudAccess && (!origin || (!options.publicAi && !options.cloudAccess.authorized(req)))) {
      return reject(401, "Unauthorized");
    }
    const wsKey = req.headers["sec-websocket-key"];
    if (!wsKey || typeof wsKey !== "string") {
      return reject(400, "Bad WebSocket Request");
    }
    if (activeSessions >= MAX_CONCURRENT) {
      return reject(503, "Too Many Active Sessions");
    }

    const cfg = getConfig();
    if (!cfg || !cfg.apiKey || !cfg.realtimeEndpoint || !cfg.realtimeModel) {
      return reject(503, "Realtime Not Configured");
    }

    if (options.cloudAccess && !options.cloudAccess.allowRealtime()) {
      return reject(429, "Too Many Requests");
    }
    const accept = crypto
      .createHash("sha1")
      .update(wsKey + WS_GUID)
      .digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    activeSessions++;
    let cleaned = false;
    const client = createServerSocket(socket);
    const pendingToUpstream = [];
    let upstream = null;
    const durationLimit = options.cloudAccess ? setTimeout(cleanup, 5 * 60 * 1000) : null;
    durationLimit?.unref();

    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      clearTimeout(durationLimit);
      activeSessions = Math.max(0, activeSessions - 1);
      if (upstream) {
        try {
          upstream.close();
        } catch {}
        upstream = null;
      }
      client.close(1000, "ended");
    }

    let upstreamUrl;
    try {
      const base = new URL(cfg.realtimeEndpoint);
      if (!["wss:", "ws:"].includes(base.protocol)) {
        throw new Error("Invalid protocol");
      }
      base.searchParams.set("model", cfg.realtimeModel);
      upstreamUrl = base.toString();
    } catch {
      client.sendText(
        JSON.stringify({
          type: "error",
          error: { message: "实时接口地址格式无效，请检查配置。" },
        }),
      );
      cleanup();
      return;
    }

    try {
      upstream = new WebSocket(upstreamUrl, {
        handshakeTimeout: 10000,
        maxPayload: MAX_FRAME_BYTES,
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
        },
      });
    } catch (err) {
      client.sendText(
        JSON.stringify({
          type: "error",
          error: { message: "无法创建阿里云实时连接：" + (err.message || "") },
        }),
      );
      cleanup();
      return;
    }

    upstream.addEventListener("open", () => {
      client.sendText(
        JSON.stringify({
          type: "nuvia.realtime.connected",
          model: cfg.realtimeModel,
          voice: cfg.voice || "Cherry",
        }),
      );
      while (pendingToUpstream.length && upstream && upstream.readyState === 1) {
        try {
          upstream.send(pendingToUpstream.shift());
        } catch {}
      }
    });

    upstream.addEventListener("message", (event) => {
      if (typeof event.data === "string") {
        client.sendText(event.data);
      }
    });

    upstream.on("error", (error) => {
      // ws reports the HTTP status for failed upgrades. Avoid logging payloads or headers.
      const status = /Unexpected server response: (\d{3})/.exec(error.message)?.[1];
      console.warn("Realtime upstream error", error.code || (status ? "HTTP " + status : error.name));
      client.sendText(
        JSON.stringify({
          type: "error",
          error: {
            message:
              "阿里云百炼实时连接异常，请核对 API Key、模型名称与网络连通性。",
          },
        }),
      );
    });

    upstream.addEventListener("close", (event) => {
      client.sendText(
        JSON.stringify({
          type: "nuvia.realtime.closed",
          code: event.code || 1000,
          reason: event.reason || "",
        }),
      );
      cleanup();
    });

    client.on("message", (text) => {
      if (!upstream) return;
      if (upstream.readyState === 1) {
        try {
          upstream.send(text);
        } catch {}
      } else if (upstream.readyState === 0 && pendingToUpstream.length < 30) {
        pendingToUpstream.push(text);
      }
    });

    client.on("close", cleanup);
  });
}

module.exports = { attachRealtimeRelay };
