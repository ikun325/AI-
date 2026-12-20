(function () {
  "use strict";

  const FRAME_INTERVAL_MS = 1200;
  const TARGET_INPUT_RATE = 16000;
  const OUTPUT_SAMPLE_RATE = 24000;
  const CHUNK_SAMPLES = 1600; // 100ms @ 16kHz

  let ws = null;
  let active = false;
  let connecting = false;
  let micStream = null;
  let inputCtx = null;
  let inputSource = null;
  let inputProcessor = null;
  let inputMuteGain = null;
  let outputCtx = null;
  let nextPlayTime = 0;
  let frameTimer = null;
  let sessionConfigured = false;
  let currentTranscript = "";
  const activeSources = new Set();
  const sampleBuffer = [];

  function rt() {
    return window.NuviaRuntime;
  }

  function serviceInfo() {
    return rt()?.getService?.() || { enabled: false, realtimeReady: false };
  }

  function canUseRealtime() {
    const svc = serviceInfo();
    return Boolean(rt()?.isCloudEnabled?.() && svc.realtimeReady);
  }

  function buildInstructions() {
    const runtime = rt();
    const member = runtime?.currentMember?.()?.name || "我";
    const prefs = Array.isArray(window.preferences)
      ? window.preferences.join("、")
      : "";
    const product = runtime?.getProduct?.();
    const lines = [
      "你是 Nuvia 食品配料安全助手「小梨」，正在和用户进行中文实时语音与视频通话。",
      "回答必须简洁口语化（每次尽量 2~4 句话），直接说结论与关键依据，不要使用 Markdown 符号或长列表。",
      `当前家庭成员：${member}；饮食关注：${prefs || "未特别设定"}。`,
      "如果你看到了用户镜头里的食品包装、配料表或营养成分表，请结合画面内容和国标 GB 28050 常识给出提醒；如果画面模糊或看不清，请礼貌提示把配料表拿近一点。",
    ];
    if (product) {
      lines.push(
        `用户当前正在查看的商品：${product.name}（${product.size || "规格未提供"}），配料：${String(product.ingredients || "").slice(0, 260)}。`,
      );
    }
    return lines.join("\n");
  }

  function floatTo16kPcm(inputFloat32, sourceRate) {
    if (sourceRate === TARGET_INPUT_RATE) {
      const out = new Int16Array(inputFloat32.length);
      for (let i = 0; i < inputFloat32.length; i++) {
        const s = Math.max(-1, Math.min(1, inputFloat32[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    }
    const ratio = sourceRate / TARGET_INPUT_RATE;
    const outLen = Math.max(1, Math.floor(inputFloat32.length / ratio));
    const out = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = inputFloat32[idx] || 0;
      const s1 = inputFloat32[Math.min(idx + 1, inputFloat32.length - 1)] || s0;
      const s = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  function bytesToBase64(bytes) {
    let binary = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      binary += String.fromCharCode.apply(
        null,
        bytes.subarray(i, Math.min(i + step, bytes.length)),
      );
    }
    return btoa(binary);
  }

  function base64ToInt16(b64) {
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(len / 2));
  }

  function flushPlayback() {
    for (const src of activeSources) {
      try {
        src.stop();
      } catch {}
    }
    activeSources.clear();
    if (outputCtx) nextPlayTime = outputCtx.currentTime;
  }

  function enqueuePcm24(b64) {
    if (!b64 || !active) return;
    if (!outputCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      } catch {
        outputCtx = new AudioCtx();
      }
    }
    if (outputCtx.state === "suspended") {
      outputCtx.resume().catch(() => {});
    }
    const pcm = base64ToInt16(b64);
    if (!pcm.length) return;
    const buffer = outputCtx.createBuffer(1, pcm.length, OUTPUT_SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;

    const source = outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outputCtx.destination);
    const now = outputCtx.currentTime;
    const startAt = Math.max(now + 0.02, nextPlayTime);
    nextPlayTime = startAt + buffer.duration;
    activeSources.add(source);
    source.onended = () => activeSources.delete(source);
    source.start(startAt);
  }

  function sendJson(obj) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  function sendSessionUpdate(overrideVoice) {
    if (sessionConfigured) return;
    sessionConfigured = true;
    const svc = serviceInfo();
    sendJson({
      type: "session.update",
      session: {
        modalities: ["text", "audio"],
        voice: overrideVoice || svc.voice || "Tina",
        instructions: buildInstructions(),
        input_audio_format: "pcm16",
        output_audio_format: "pcm24",
        turn_detection: {
          type: "server_vad",
          threshold: 0.5,
          silence_duration_ms: 800,
        },
      },
    });
  }

  function captureVideoFrameBase64() {
    const video = document.querySelector("#camera-video");
    const frozenImg = document.querySelector("#frozen-frame");
    let source = null;
    let w = 0;
    let h = 0;
    if (
      video &&
      !video.hidden &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      source = video;
      w = video.videoWidth;
      h = video.videoHeight;
    } else if (
      frozenImg &&
      !frozenImg.hidden &&
      frozenImg.naturalWidth > 0 &&
      frozenImg.naturalHeight > 0
    ) {
      source = frozenImg;
      w = frozenImg.naturalWidth;
      h = frozenImg.naturalHeight;
    }
    if (!source) return null;
    const maxSide = 512;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const comma = dataUrl.indexOf(",");
    return comma > 0 ? dataUrl.slice(comma + 1) : null;
  }

  function startFrameLoop() {
    if (frameTimer) clearInterval(frameTimer);
    frameTimer = setInterval(() => {
      if (!active || !ws || ws.readyState !== WebSocket.OPEN) return;
      const b64 = captureVideoFrameBase64();
      if (b64) {
        sendJson({
          type: "input_image_buffer.append",
          image: b64,
        });
      }
    }, FRAME_INTERVAL_MS);
  }

  async function startMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        window.isSecureContext
          ? "当前浏览器不支持麦克风权限"
          : "手机浏览器需使用 https:// 链接才能开启麦克风和实时通话",
      );
    }
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    inputCtx = new AudioCtx();
    if (inputCtx.state === "suspended") await inputCtx.resume();
    inputSource = inputCtx.createMediaStreamSource(micStream);
    inputProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
    inputMuteGain = inputCtx.createGain();
    inputMuteGain.gain.value = 0;

    sampleBuffer.length = 0;
    inputProcessor.onaudioprocess = (event) => {
      if (!active || !ws || ws.readyState !== WebSocket.OPEN) return;
      const channelData = event.inputBuffer.getChannelData(0);
      const pcm = floatTo16kPcm(channelData, inputCtx.sampleRate);
      for (let i = 0; i < pcm.length; i++) sampleBuffer.push(pcm[i]);
      while (sampleBuffer.length >= CHUNK_SAMPLES) {
        const chunk = new Int16Array(sampleBuffer.splice(0, CHUNK_SAMPLES));
        const bytes = new Uint8Array(
          chunk.buffer,
          chunk.byteOffset,
          chunk.byteLength,
        );
        sendJson({
          type: "input_audio_buffer.append",
          audio: bytesToBase64(bytes),
        });
      }
    };

    inputSource.connect(inputProcessor);
    inputProcessor.connect(inputMuteGain);
    inputMuteGain.connect(inputCtx.destination);
  }

  function setAnswer(text, labelText) {
    const node = document.querySelector("#answer-text");
    const label = document.querySelector(".answer-source");
    if (node && text != null) node.textContent = text;
    if (label && labelText != null) label.textContent = labelText;
  }

  function syncUi(stateLabel) {
    const pill = document.querySelector("#realtime-call-toggle");
    const micBtn = document.querySelector("#mic-button");
    const micState = document.querySelector("#mic-state");
    const camStatus = document.querySelector("#camera-status");
    const ready = canUseRealtime();

    if (pill) {
      pill.classList.toggle("is-realtime-active", active);
      pill.classList.toggle("is-realtime-connecting", connecting);
      pill.classList.toggle("is-realtime-ready", ready && !active);
      const labelEl = pill.querySelector(".live-pill-text");
      if (labelEl) {
        labelEl.textContent = active
          ? "实时通话中 · 点按挂断"
          : connecting
            ? "正在连接阿里云百炼…"
            : ready
              ? "开始实时视频通话"
              : "视频对话";
      }
    }
    if (micBtn) {
      micBtn.classList.toggle("listening", active || connecting);
      micBtn.setAttribute(
        "aria-label",
        active ? "挂断实时语音通话" : "开始实时语音或语音输入",
      );
    }
    if (micState) {
      if (stateLabel) micState.textContent = stateLabel;
      else if (active) micState.textContent = "实时通话中 · 说话可随时打断";
      else if (connecting) micState.textContent = "正在连接通义实时语音…";
      else if (ready) micState.textContent = "点按麦克风开启实时通话";
      else micState.textContent = "点按麦克风说话";
    }
    if (camStatus && active) {
      const hasCam = !document.querySelector("#camera-video")?.hidden;
      camStatus.classList.add("live");
      camStatus.innerHTML = hasCam
        ? "<span></span>阿里云百炼实时音视频 · 镜头画面同步中"
        : "<span></span>阿里云百炼实时语音通话中";
    }
  }

  function handleServerMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const type = msg.type || "";
    if (type === "nuvia.realtime.connected" || type === "session.created") {
      connecting = false;
      active = true;
      sendSessionUpdate(msg.voice);
      syncUi("已连通 · 随时开口说话");
      setAnswer(
        "阿里云百炼实时通话已接通，把包装对准镜头或直接问我吧。",
        "阿里云百炼 · 实时通话",
      );
      return;
    }
    if (type === "input_audio_buffer.speech_started") {
      flushPlayback();
      currentTranscript = "";
      syncUi("正在聆听…");
      return;
    }
    if (type === "response.created") {
      currentTranscript = "";
      syncUi("小梨正在回复…（说话可打断）");
      return;
    }
    if (type === "response.audio.delta" && msg.delta) {
      enqueuePcm24(msg.delta);
      return;
    }
    if (
      (type === "response.audio_transcript.delta" ||
        type === "response.text.delta") &&
      typeof msg.delta === "string"
    ) {
      currentTranscript += msg.delta;
      setAnswer(currentTranscript, "阿里云百炼 · 实时通话");
      return;
    }
    if (type === "response.done") {
      syncUi("实时通话中 · 说话可随时打断");
      return;
    }
    if (type === "error") {
      const errText =
        msg.error?.message || msg.message || "阿里云百炼实时通话返回异常";
      setAnswer(errText, "实时通话异常");
      if (typeof toast === "function") toast(errText);
      stop(true);
      return;
    }
    if (type === "nuvia.realtime.closed") {
      if (active || connecting) {
        const reason = msg.reason ? `（${msg.reason}）` : "";
        if (typeof toast === "function")
          toast("实时通话已断开" + reason);
        stop(true);
      }
    }
  }

  async function start(options = {}) {
    if (active || connecting) return true;
    const svc = serviceInfo();
    if (!svc.realtimeReady) {
      if (typeof toast === "function") {
        toast("请先在「AI 服务与语音」填写阿里云百炼 API Key");
      }
      window.NuviaFeatures?.openService?.();
      return false;
    }
    if (!rt()?.isCloudEnabled?.()) {
      rt()?.setCloudEnabled?.(true);
    }

    connecting = true;
    sessionConfigured = false;
    currentTranscript = "";
    syncUi("正在准备麦克风与实时通道…");

    // Unlock WebAudio output inside the user gesture for iOS Safari.
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !outputCtx) {
        try {
          outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
        } catch {
          outputCtx = new AudioCtx();
        }
      }
      if (outputCtx && outputCtx.state === "suspended") {
        outputCtx.resume().catch(() => {});
      }
    } catch {}

    try {
      if (options.withCamera && typeof startMedia === "function") {
        const video = document.querySelector("#camera-video");
        if (video?.hidden) {
          await startMedia("ai").catch(() => false);
        }
      }
      await startMicrophone();
    } catch (err) {
      connecting = false;
      cleanupAudio();
      const message =
        err?.name === "NotAllowedError"
          ? "麦克风权限未开启，请允许麦克风访问后再发起实时通话"
          : err?.message || "无法启动麦克风";
      if (typeof toast === "function") toast(message);
      syncUi();
      return false;
    }

    const apiBase = (document.documentElement.dataset.apiBase || "").replace(/\/+$/, "");
    const wsBase = apiBase
      ? apiBase.replace(/^https:/, "wss:").replace(/^http:/, "ws:")
      : `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`;
    const wsUrl = `${wsBase}/api/realtime`;
    try {
      ws = new WebSocket(wsUrl);
    } catch (err) {
      connecting = false;
      cleanupAudio();
      if (typeof toast === "function")
        toast("实时通道创建失败：" + (err?.message || ""));
      syncUi();
      return false;
    }

    ws.addEventListener("open", () => {
      active = true;
      startFrameLoop();
      syncUi("正在握手阿里云百炼…");
    });

    ws.addEventListener("message", (event) => {
      if (typeof event.data === "string") handleServerMessage(event.data);
    });

    ws.addEventListener("error", () => {
      if (active || connecting) {
        if (typeof toast === "function")
          toast("实时通道连接失败，请核对阿里云百炼 API Key 与模型名");
        stop(true);
      }
    });

    ws.addEventListener("close", () => {
      if (active || connecting) stop(true);
    });

    return true;
  }

  function cleanupAudio() {
    if (frameTimer) {
      clearInterval(frameTimer);
      frameTimer = null;
    }
    flushPlayback();
    if (inputProcessor) {
      try {
        inputProcessor.disconnect();
      } catch {}
      inputProcessor.onaudioprocess = null;
      inputProcessor = null;
    }
    if (inputSource) {
      try {
        inputSource.disconnect();
      } catch {}
      inputSource = null;
    }
    if (inputMuteGain) {
      try {
        inputMuteGain.disconnect();
      } catch {}
      inputMuteGain = null;
    }
    if (inputCtx) {
      try {
        inputCtx.close();
      } catch {}
      inputCtx = null;
    }
    if (micStream) {
      micStream.getTracks().forEach((track) => track.stop());
      micStream = null;
    }
    sampleBuffer.length = 0;
  }

  function stop(silent = false) {
    const wasRunning = active || connecting;
    active = false;
    connecting = false;
    sessionConfigured = false;
    cleanupAudio();
    if (ws) {
      try {
        ws.close(1000, "user hangup");
      } catch {}
      ws = null;
    }
    syncUi();
    const camStatus = document.querySelector("#camera-status");
    const video = document.querySelector("#camera-video");
    if (camStatus) {
      if (video && !video.hidden) {
        camStatus.classList.add("live");
        camStatus.innerHTML = "<span></span>相机已开启 · 可定格识别";
      } else {
        camStatus.classList.remove("live");
        camStatus.innerHTML = "<span></span>相机未开启";
      }
    }
    if (wasRunning && !silent && typeof toast === "function") {
      toast("已挂断实时通话");
    }
  }

  function toggle(options = {}) {
    if (active || connecting) {
      stop(false);
      return false;
    }
    return start(options);
  }

  function sendText(text) {
    if (!active || !ws || ws.readyState !== WebSocket.OPEN) return false;
    const clean = String(text || "").trim();
    if (!clean) return false;
    flushPlayback();
    currentTranscript = "";
    sendJson({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: clean }],
      },
    });
    sendJson({ type: "response.create" });
    syncUi("已发送，等待小梨语音回复…");
    return true;
  }

  window.addEventListener("nuvia:service", () => syncUi());
  window.addEventListener("nuvia:context", () => {
    if (active && ws && ws.readyState === WebSocket.OPEN) {
      sessionConfigured = false;
      sendSessionUpdate();
    }
  });

  window.NuviaRealtime = {
    start,
    stop,
    toggle,
    isActive: () => active || connecting,
    canUseRealtime,
    sendText,
    syncUi,
  };
})();
