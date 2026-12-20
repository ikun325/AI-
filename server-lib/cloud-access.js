"use strict";

const { createHmac, randomBytes, timingSafeEqual } = require("node:crypto");

const COOKIE = "__Host-nuvia-access";
const SESSION_SECONDS = 12 * 60 * 60;
const AI_ROUTES = new Set([
  "/api/chat", "/api/intent", "/api/vision", "/api/nutrition", "/api/realtime",
]);

function rateLimit(maximum, milliseconds) {
  let resetAt = 0;
  let count = 0;
  return () => {
    const now = Date.now();
    if (now >= resetAt) {
      resetAt = now + milliseconds;
      count = 0;
    }
    if (count >= maximum) return false;
    count++;
    return true;
  };
}

function sameValue(a, b) {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}

function createCloudAccess(code) {
  if (typeof code !== "string" || code.length < 16) {
    throw new Error("Set NUVIA_ACCESS_CODE to a randomly generated code with at least 16 characters.");
  }
  // Sessions survive restarts with the same code, and rotating it revokes them.
  const sign = (value) => createHmac("sha256", code).update(value).digest("base64url");
  const checkAttempts = rateLimit(30, 60 * 1000);
  const allowText = rateLimit(160, 60 * 60 * 1000);
  const allowRealtime = rateLimit(24, 60 * 60 * 1000);

  function authorized(request) {
    const match = String(request.headers.cookie || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(COOKIE + "="));
    const value = match?.slice(COOKIE.length + 1) || "";
    const [expires, nonce, signature] = value.split(".");
    if (!/^\d{10}$/.test(expires) || !/^[A-Za-z0-9_-]{22}$/.test(nonce || "") ||
        !/^[A-Za-z0-9_-]{43}$/.test(signature || "") || Number(expires) <= Date.now() / 1000) {
      return false;
    }
    return sameValue(signature, sign(expires + "." + nonce));
  }

  function canTryCode() {
    return checkAttempts();
  }

  function startSession(submittedCode) {
    if (typeof submittedCode !== "string" || submittedCode.length > 128 ||
        !sameValue(submittedCode.trim(), code)) return "";
    const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
    const payload = expires + "." + randomBytes(16).toString("base64url");
    return COOKIE + "=" + payload + "." + sign(payload) +
      "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + SESSION_SECONDS;
  }

  function isProtected(route, method) {
    return AI_ROUTES.has(route) ||
      (method !== "GET" && (route.startsWith("/api/mail/") || route.startsWith("/api/account/")));
  }

  return { authorized, startSession, canTryCode, isProtected, allowText, allowRealtime,
    isMetered: (route) => AI_ROUTES.has(route) };
}

module.exports = { createCloudAccess };
