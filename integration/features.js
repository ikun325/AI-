(function () {
  "use strict";
  const rt = window.NuviaRuntime;
  const cfg = window.NuviaConfig;
  const esc = escapeHTML;
  let nutritionProduct = "";
  let nutritionGeneration = 0;
  let nutritionImage = "";
  let memberPreviewUrl = "";
  let pendingIntent = null;
  const initialProductIds = products.map(item => item.id);
  const field = (label, id, value = "", extra = "") =>
    `<label class="field-label" for="${id}">${esc(label)}</label><input class="single-input" id="${id}" value="${esc(value)}" ${extra}>`;
  const action = (id, label, primary = false) =>
    `<button type="button" class="sheet-button ${primary ? "primary-button" : "sheet-secondary"}" id="${id}">${label}</button>`;
  function sheet(title, html) {
    if (detailDialog.open) detailDialog.close();
    openSheet(esc(title), html);
    sheetDialog.scrollTop = 0;
  }
  function currentProduct() {
    return rt.getProduct() || window.NuviaIntegration.getActiveProduct();
  }
  function requireProduct() {
    const product = currentProduct();
    if (!product) {
      chooseProduct();
      return null;
    }
    return product;
  }
  function refreshDetail(id) {
    renderProducts();
    window.NuviaIntegration.showProduct(id);
  }
  document
    .querySelector("#preferences")
    .insertAdjacentHTML(
      "afterend",
      '<div class="workspace-inline"><span id="current-member-label"></span><button class="text-button" id="custom-interest">添加关注</button><button class="text-button" id="intent-settings">用一句话设置</button></div><div id="custom-interest-list" class="custom-interest-list"></div>',
    );
  document
    .querySelector(".ai-secondary")
    .insertAdjacentHTML(
      "afterend",
      '<div class="ai-tools"><button id="select-ai-product">选择食品</button><button id="recognize-frame">识别画面</button><button id="ai-conversation">对话记录</button><button id="ai-service">AI 设置</button></div><div id="ai-evidence"></div><div id="ai-gap"></div>',
    );
  document
    .querySelector(".catalog-heading, #product-carousel")
    .insertAdjacentHTML(
      "beforebegin",
      '<div class="catalog-tools"><label for="catalog-sort">排序</label><select id="catalog-sort" aria-label="食品排序"><option value="match">默认顺序</option><option value="sugar">糖从低到高</option><option value="sodium">钠从低到高</option><option value="length">配料从少到多</option></select><button class="text-button" id="home-basket">购物篮</button></div>',
    );

  function paintWorkspace() {
    if (contextProduct?.id !== rt.state.currentId) paintTurn(null);
    document.querySelector("#current-member-label").textContent =
      `当前为${rt.currentMember().name}设置`;
    const custom = preferences.filter(
      (name) => !cfg.interests.some((item) => item.name === name),
    );
    document.querySelector("#custom-interest-list").innerHTML = custom
      .map(
        (name) =>
          `<button data-remove-interest="${esc(name)}">${esc(name)} ${icon("x")}</button>`,
      )
      .join("");
    document.querySelector("#select-ai-product").textContent =
      rt.getProduct()?.name || "选择食品";
  }
  let llmConfigCache = null;
  function paintService() {
    document.querySelector("#ai-service").textContent = rt.getService().accessRequired ? "解锁 AI" : "AI 设置";
    const cloudToggle = document.querySelector("#cloud-enabled");
    if (cloudToggle) {
      cloudToggle.disabled = !rt.getService().enabled;
      cloudToggle.checked = rt.isCloudEnabled();
    }
    const stateEl = document.querySelector("#service-state");
    if (stateEl) {
      stateEl.textContent = serviceDescription();
    }
    window.NuviaRealtime?.syncUi?.();
  }
  function serviceDescription() {
    const status = rt.getService();
    if (!status.enabled) {
      return "当前尚未配置可用的云端 API Key，本地 OCR 识别与国标规则分析可继续使用。";
    }
    const label = status.presetLabel || status.service;
    const rtNote = status.realtimeReady
      ? ` · 实时音视频通话（${status.realtimeModel}）已就绪`
      : "";
    return `已配置 ${label}（${status.model || status.service}）${rtNote}。当前${rt.isCloudEnabled() ? "已开启云端" : "处于本地模式"}。`;
  }
  function applyPresetToForm(preset) {
    const form = document.querySelector("#llm-config-form");
    if (!form) return;
    form.dataset.preset = preset;
    form.querySelectorAll("[data-llm-preset]").forEach((btn) => {
      const active = btn.dataset.llmPreset === preset;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    const presets = llmConfigCache?.presets || {};
    const defaults =
      presets[preset] ||
      (preset === "zhipu"
        ? {
            endpoint: "https://open.bigmodel.cn/api/paas/v4",
            model: "glm-4.6v-flash",
            realtimeEndpoint: "",
            realtimeModel: "",
            voice: "",
          }
        : {
            endpoint:
              "https://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
            model: "qwen3.8-flash",
            realtimeEndpoint:
              "wss://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime",
            realtimeModel: "qwen3.8-omni-flash-realtime",
            voice: "Cherry",
          });
    const isCurrentPreset = llmConfigCache?.preset === preset;
    const ep = document.querySelector("#llm-endpoint");
    const model = document.querySelector("#llm-model");
    const rtWrap = document.querySelector("#llm-realtime-fields");
    const rtEp = document.querySelector("#llm-rt-endpoint");
    const rtModel = document.querySelector("#llm-rt-model");
    const voice = document.querySelector("#llm-voice");
    const keyInput = document.querySelector("#llm-api-key");
    const keyHint = document.querySelector("#llm-key-hint");
    const modelChips = document.querySelector("#llm-model-chips");

    if (ep) ep.value = isCurrentPreset ? llmConfigCache.endpoint || defaults.endpoint : defaults.endpoint;
    if (model) model.value = isCurrentPreset ? llmConfigCache.model || defaults.model : defaults.model;
    if (rtWrap) rtWrap.hidden = preset === "zhipu";
    if (rtEp) rtEp.value = isCurrentPreset ? llmConfigCache.realtimeEndpoint || defaults.realtimeEndpoint : defaults.realtimeEndpoint;
    if (rtModel) rtModel.value = isCurrentPreset ? llmConfigCache.realtimeModel || defaults.realtimeModel : defaults.realtimeModel;
    if (voice && (defaults.voice || llmConfigCache?.voice)) {
      voice.value = (isCurrentPreset && llmConfigCache?.voice) || defaults.voice || "Cherry";
    }
    if (keyInput) {
      keyInput.value = "";
      if (preset === "dashscope") {
        keyInput.placeholder =
          isCurrentPreset && llmConfigCache?.hasKey
            ? `已保存 ${llmConfigCache.keyMask}（留空保持不变）`
            : llmConfigCache?.hasDashscopeBackup
              ? "已备份阿里云百炼 Key（留空自动恢复）"
              : "粘贴百炼业务空间 API Key（sk-ws-...）";
      } else {
        keyInput.placeholder =
          isCurrentPreset && llmConfigCache?.hasKey
            ? `已保存 ${llmConfigCache.keyMask}（留空保持不变）`
            : llmConfigCache?.hasZhipuBackup
              ? "已备份原智谱 Key（留空自动恢复）"
              : "粘贴智谱 API Key";
      }
    }
    if (keyHint) {
      if (preset === "dashscope") {
        keyHint.textContent =
          isCurrentPreset && llmConfigCache?.hasKey
            ? `当前已保存阿里云百炼 Key（${llmConfigCache.keyMask}），如需更换直接粘贴新 Key。`
            : llmConfigCache?.hasDashscopeBackup
              ? "检测到已备份的阿里云百炼 Key，留空直接点击「保存并启用」即可切回。"
              : "在阿里云百炼控制台 → API Key 中复制 sk-ws-... 密钥，仅保存在本机 private/llm.config.json。";
      } else {
        keyHint.textContent =
          isCurrentPreset && llmConfigCache?.hasKey
            ? `当前已使用智谱 Key（${llmConfigCache.keyMask}）。`
            : llmConfigCache?.hasZhipuBackup
              ? "原智谱 GLM 配置已安全备份，留空直接点击「保存并启用」即可一键切回。"
              : "填写智谱开放平台 API Key。";
      }
    }
    if (modelChips) {
      const choices =
        preset === "zhipu"
          ? ["glm-4.6v-flash", "glm-4.5v", "glm-4v-plus"]
          : ["qwen3.8-flash", "qwen3.8-max", "qwen4-max"];
      modelChips.innerHTML = choices
        .map(
          (name) =>
            `<button type="button" class="llm-chip" data-fill-model="${esc(name)}">${esc(name)}</button>`,
        )
        .join("");
    }
  }
  function openService() {
    const status = rt.getService();
    if (status.accessRequired) {
      sheet(
        "解锁 AI",
        `<p class="sheet-copy">输入体验码，开启文字问答和实时视频对话。</p>
        <form id="cloud-access-form">
          <label class="field-label" for="cloud-access-code">体验码</label>
          <input class="single-input" type="password" id="cloud-access-code" name="code"
            autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="128" required>
          <p class="form-error" id="cloud-access-error" role="status"></p>
          <button type="submit" class="sheet-button primary-button">开启 AI</button>
        </form>`,
      );
      return;
    }
    if (status.managed) {
      sheet(
        "AI 设置",
        `<p class="sheet-copy" id="service-state">${esc(serviceDescription())}</p>
        <label class="toggle-row"><span>开启在线识别、问答和实时通话</span><input id="cloud-enabled" type="checkbox" ${rt.isCloudEnabled() ? "checked" : ""} ${!status.enabled ? "disabled" : ""}></label>
        <label class="toggle-row"><span>语音播报</span><input id="tts-enabled" type="checkbox" ${rt.state.tts ? "checked" : ""}></label>
        ${action("stop-ai-answer", "停止当前回答与实时通话")}`,
      );
      return;
    }
    const initialPreset = status.preset === "zhipu" ? "zhipu" : "dashscope";
    sheet(
      "AI 设置",
      `<p class="sheet-copy" id="service-state">${esc(serviceDescription())}</p>
      <div class="llm-card">
        <div class="llm-preset-bar" role="group" aria-label="选择大模型服务商">
          <button type="button" class="llm-preset-btn ${initialPreset === "dashscope" ? "active" : ""}" data-llm-preset="dashscope" aria-pressed="${initialPreset === "dashscope"}">
            <strong>阿里云百炼</strong><span>Qwen-VL + 实时音视频</span>
          </button>
          <button type="button" class="llm-preset-btn ${initialPreset === "zhipu" ? "active" : ""}" data-llm-preset="zhipu" aria-pressed="${initialPreset === "zhipu"}">
            <strong>智谱 GLM</strong><span>原配置一键切回</span>
          </button>
        </div>
        <form id="llm-config-form" data-preset="${esc(initialPreset)}">
          <label class="field-label" for="llm-api-key">API Key</label>
          <div class="llm-key-row">
            <input class="single-input" id="llm-api-key" type="password" autocomplete="off" spellcheck="false" placeholder="正在读取本机配置…">
            <button type="button" class="llm-eye-btn" id="llm-toggle-key" aria-label="显示或隐藏 API Key">显示</button>
          </div>
          <p class="llm-hint" id="llm-key-hint">API Key 仅保存在本机 private 目录，不会暴露到浏览器前端。</p>

          <label class="field-label" for="llm-model">视觉与问答模型</label>
          <input class="single-input" id="llm-model" maxlength="100" required value="${esc(status.model || "qwen3.8-flash")}">
          <div class="llm-chips" id="llm-model-chips"></div>

          <div id="llm-realtime-fields" ${initialPreset === "zhipu" ? "hidden" : ""}>
            <label class="field-label" for="llm-rt-model">实时音视频模型（Qwen-Omni-Realtime）</label>
            <input class="single-input" id="llm-rt-model" maxlength="100" value="${esc(status.realtimeModel || "qwen3.8-omni-flash-realtime")}">
            <div class="llm-chips">
              <button type="button" class="llm-chip" data-fill-rt-model="qwen3.8-omni-flash-realtime">qwen3.8-omni-flash-realtime</button>
              <button type="button" class="llm-chip" data-fill-rt-model="qwen3.5-omni-plus-realtime-2026-03-15">qwen3.5-omni-plus-realtime</button>
            </div>
            <label class="field-label" for="llm-voice">实时通话音色（Qwen3.8-Omni 官方音色）</label>
            <select class="single-input" id="llm-voice">
              <option value="Tina">Tina（甜甜）· 温热奶茶甜美亲切女声（推荐）</option>
              <option value="Cindy">Cindy（林欣宜）· 台湾甜美温柔小姐姐</option>
              <option value="Liora Mira">Liora Mira（清欢）· 温暖治愈日常女声</option>
              <option value="Cherry">Cherry（芊悦）· 阳光明快标准小姐姐</option>
              <option value="Maia">Maia（四月）· 知性温柔沉稳女声</option>
              <option value="Bella">Bella（萌宝）· 活泼可爱元气俏皮女声</option>
              <option value="Katerina">Katerina（卡捷琳娜）· 成熟有气场御姐音</option>
              <option value="Raymond">Raymond（林川野）· 清亮自然阳光男声</option>
              <option value="Zane">Zane（泽恩）· 成熟磁性低沉男声</option>
              <option value="Serena">Serena · 知性清晰女声</option>
              <option value="Ethan">Ethan · 沉稳清晰男声</option>
            </select>
            <details class="llm-advanced">
              <summary>高级：自定义地域/业务空间接口地址</summary>
              <label class="field-label" for="llm-endpoint">HTTP 兼容接口（Base URL）</label>
              <input class="single-input" id="llm-endpoint" value="https://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/compatible-mode/v1">
              <label class="field-label" for="llm-rt-endpoint">实时 WebSocket 地址</label>
              <input class="single-input" id="llm-rt-endpoint" value="wss://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime">
            </details>
          </div>

          <p id="llm-test-status" class="llm-test-status" role="status" hidden></p>
          <p id="llm-form-error" class="form-error" role="alert"></p>
          <div class="llm-actions">
            <button type="button" class="sheet-button sheet-secondary" id="llm-test-btn">测试连通</button>
            <button type="submit" class="sheet-button primary-button" id="llm-save-btn">保存并启用</button>
          </div>
        </form>
      </div>
      <label class="toggle-row"><span>开启云端识别、问答与实时通话</span><input id="cloud-enabled" type="checkbox" ${rt.isCloudEnabled() ? "checked" : ""} ${!status.enabled ? "disabled" : ""}></label>
      <p class="sheet-preview-notice">开启后，拍照识别、营养表解析与 AI 视频对话将通过本机服务端转发至所选大模型；关闭时随时回到纯本地 OCR + 国标规则模式。</p>
      <label class="toggle-row"><span>普通问答语音播报（TTS）</span><input id="tts-enabled" type="checkbox" ${rt.state.tts ? "checked" : ""}></label>
      ${action("stop-ai-answer", "停止当前回答与实时通话")}`,
    );

    fetch("/api/llm/config", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!data?.ok || !document.querySelector("#llm-config-form")) return;
        llmConfigCache = data.config;
        const preset =
          data.config.preset === "zhipu" ? "zhipu" : "dashscope";
        applyPresetToForm(preset);
      })
      .catch(() => {
        applyPresetToForm(initialPreset);
      });
  }
  window.addEventListener("nuvia:unlock-ai", openService);
  document.addEventListener("submit", async (event) => {
    const form = event.target;
    if (form.id !== "cloud-access-form") return;
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    const error = form.querySelector("#cloud-access-error");
    if (button.disabled) return;
    button.disabled = true;
    error.textContent = "";
    try {
      const apiBase = (document.documentElement.dataset.apiBase || "").replace(/\/+$/, "");
      const response = await fetch(apiBase + "/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: form.elements.code.value }),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "暂时无法开启 AI，请稍后再试。");
      const updated = await rt.refreshService({ autoEnable: true });
      if (!updated.enabled) throw new Error("AI 暂时无法连接，请稍后再试。");
      if (form.isConnected && sheetDialog.open) sheetDialog.close();
      toast("AI 已开启");
    } catch (reason) {
      error.textContent = reason instanceof TypeError ? "暂时无法连接服务，请稍后再试。" : reason.message;
    } finally {
      button.disabled = false;
    }
  });
  function collectLlmFormPayload() {
    const form = document.querySelector("#llm-config-form");
    const preset = form?.dataset.preset || "dashscope";
    const endpointEl = document.querySelector("#llm-endpoint");
    const defaultEndpoint =
      preset === "zhipu"
        ? "https://open.bigmodel.cn/api/paas/v4"
        : "https://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/compatible-mode/v1";
    return {
      preset,
      apiKey: document.querySelector("#llm-api-key")?.value.trim() || "",
      endpoint: endpointEl?.value.trim() || defaultEndpoint,
      model: document.querySelector("#llm-model")?.value.trim() || "",
      realtimeEndpoint:
        preset === "zhipu"
          ? ""
          : document.querySelector("#llm-rt-endpoint")?.value.trim() ||
            "wss://ws-lvorx9qcj3mbgd2g.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime",
      realtimeModel:
        preset === "zhipu"
          ? ""
          : document.querySelector("#llm-rt-model")?.value.trim() ||
            "qwen3.8-omni-flash-realtime",
      voice:
        preset === "zhipu"
          ? ""
          : document.querySelector("#llm-voice")?.value || "Cherry",
    };
  }
  async function testLlmConnection() {
    const statusEl = document.querySelector("#llm-test-status");
    const errEl = document.querySelector("#llm-form-error");
    const btn = document.querySelector("#llm-test-btn");
    if (!statusEl || !btn) return;
    if (errEl) errEl.textContent = "";
    statusEl.hidden = false;
    statusEl.className = "llm-test-status is-pending";
    statusEl.textContent = "正在发送连通性测试请求…";
    btn.disabled = true;
    try {
      const payload = collectLlmFormPayload();
      const res = await fetch("/api/llm/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!statusEl.isConnected) return;
      if (data.ok) {
        statusEl.className = "llm-test-status is-ok";
        statusEl.textContent = `连通成功（${data.latencyMs} ms）· ${data.service} · ${data.model}`;
      } else {
        statusEl.className = "llm-test-status is-err";
        statusEl.textContent = data.message || "连通测试未通过，请核对配置";
      }
    } catch {
      if (statusEl.isConnected) {
        statusEl.className = "llm-test-status is-err";
        statusEl.textContent = "无法连接本机预览服务，请确认服务已启动";
      }
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  }
  function openFamily() {
    clearMemberPreview();
    sheet(
      "家庭档案",
      `<p class="sheet-copy">每位成员分别保存关注项。切换后，食品分析会按该成员的关注重新计算。</p><div class="family-list">${rt.state.members.map((member) => `<article class="member-card ${member.id === rt.state.activeMember ? "selected" : ""}"><button class="member-select" data-member="${esc(member.id)}">${member.avatar ? `<img src="${esc(member.avatar)}" alt="">` : `<span>${icon("user")}</span>`}<div><strong>${esc(member.name)}</strong><p>${esc(member.interests.join("、") || "尚未设置关注")}</p></div>${member.id === rt.state.activeMember ? icon("check") : ""}</button><button class="text-button" data-edit-member="${esc(member.id)}">编辑</button></article>`).join("")}</div><form id="add-member-form">${field("添加成员", "member-name", "", 'maxlength="16" placeholder="输入成员称呼" required')}<button class="primary-button sheet-button" type="submit">添加成员</button></form>`,
    );
  }
  function clearMemberPreview() {
    if (memberPreviewUrl) URL.revokeObjectURL(memberPreviewUrl);
    memberPreviewUrl = "";
  }
  function editMember(id) {
    const member = rt.state.members.find((item) => item.id === id);
    if (!member) return;
    clearMemberPreview();
    sheet(
      "编辑家庭成员",
      `<form id="edit-member-form" class="member-editor" data-member-id="${esc(id)}"><div class="member-avatar-picker"><label class="member-avatar-pick" for="member-avatar"><span class="member-avatar-preview" id="member-avatar-preview">${member.avatar ? `<img src="${esc(member.avatar)}" alt="">` : `<span>${esc(member.name.slice(0, 1))}</span>`}</span><span class="member-avatar-change">${icon("camera")}更换头像</span></label><input id="member-avatar" class="member-avatar-input" type="file" accept="image/*" aria-describedby="member-avatar-help"><p id="member-avatar-help">支持图片，最大 10 MB</p></div>${field("成员称呼", "edit-member-name", member.name, 'maxlength="16" autocomplete="nickname" required')}<button class="primary-button sheet-button member-save" type="submit">保存更改</button></form>${id === "self" ? "" : `<div class="member-delete-row">${action("delete-member", "删除这个成员")}</div>`}<p id="member-error" class="form-error" role="alert"></p>`,
    );
  }
  function previewMemberAvatar(file) {
    const input = document.querySelector("#member-avatar");
    const preview = document.querySelector("#member-avatar-preview");
    const error = document.querySelector("#member-error");
    if (!input || !preview || !file) return;
    const restorePreview = () => {
      const memberId = document.querySelector("#edit-member-form")?.dataset.memberId;
      const member = rt.state.members.find((item) => item.id === memberId);
      if (!member) return;
      if (member.avatar) {
        const image = new Image();
        image.alt = "";
        image.src = member.avatar;
        preview.replaceChildren(image);
      } else {
        const initial = document.createElement("span");
        initial.textContent = member.name.slice(0, 1);
        preview.replaceChildren(initial);
      }
    };
    clearMemberPreview();
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      input.value = "";
      error.textContent = "请选择小于 10 MB 的图片";
      restorePreview();
      return;
    }
    error.textContent = "";
    const url = URL.createObjectURL(file);
    memberPreviewUrl = url;
    const image = new Image();
    image.alt = "";
    image.onload = () => {
      if (memberPreviewUrl === url && preview.isConnected)
        preview.replaceChildren(image);
    };
    image.onerror = () => {
      if (memberPreviewUrl !== url) return;
      input.value = "";
      error.textContent = "图片无法预览，请换一张";
      clearMemberPreview();
      restorePreview();
    };
    image.src = url;
  }
  function customInterest() {
    sheet(
      "添加个人关注",
      `<p class="sheet-copy">输入需要留意的具体配料名称。匹配结果会保留原文和依据。</p><form id="custom-interest-form">${field("配料或忌口名称", "interest-name", "", 'maxlength="24" required placeholder="例如，芝麻"')}<p id="interest-error" class="form-error" role="alert"></p><button class="primary-button sheet-button" type="submit">添加关注</button></form>`,
    );
  }
  function openIntent() {
    pendingIntent = null;
    sheet(
      "用一句话设置关注",
      '<form id="intent-form"><label class="field-label" for="intent-text">说说你的关注和这次的食用量</label><textarea class="sheet-input" id="intent-text" maxlength="1000" required placeholder="例如，我乳糖不耐受，想控制糖，这次吃 100 克"></textarea><button class="primary-button sheet-button" type="submit">识别设置</button></form><div id="intent-result" role="status"></div>',
    );
  }
  function chooseProduct() {
    sheet(
      "选择当前食品",
      '<input class="single-input" type="search" id="ai-food-search" aria-label="搜索食品" placeholder="搜索食品名称"><div class="sheet-list" id="ai-food-list"></div>',
    );
    renderFoodChoices("");
  }
  function renderFoodChoices(query) {
    document.querySelector("#ai-food-list").innerHTML =
      products
        .map((item) => rt.present(item))
        .filter((item) =>
          item.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .slice(0, 40)
        .map(
          (item) =>
            `<button class="recent-item" data-ai-food="${esc(item.id)}"><img src="${asset(item)}" alt=""><div><strong>${esc(item.name)}</strong><p>${esc(item.kind)}</p></div>${icon("chevronRight")}</button>`,
        )
        .join("") || '<p class="sheet-empty">没有找到，可以先识别配料表。</p>';
  }
  function enhanceDetail(product, result) {
    const report = window.SACGap.detectGaps({
      result,
      input: rt.inputFor(product),
      profile: rt.profile(),
    });
    const consumption = (result.consumption || [])
      .map(
        (item) =>
          `<div class="intake-result"><strong>${esc(item.metricLabel)} ${esc(item.per)} ${esc(item.unit)}</strong><p>${esc(item.intakeText)} · 占参考目标 ${esc(item.ratioPct)}</p><small>${esc(item.basis)}</small></div>`,
      )
      .join("");
    document
      .querySelector(".detail-actions")
      .insertAdjacentHTML(
        "beforebegin",
        `<section class="workspace-detail"><div class="detail-section-heading"><h2>这次吃多少</h2><button class="text-button" id="edit-intake">设置食用量</button></div>${consumption || '<p class="sheet-copy">补充食用量和营养表后，查看本次摄入量。</p>'}<div class="detail-section-heading"><h2>资料覆盖</h2><button class="text-button" id="open-analysis-report">完整报告</button></div><div class="coverage-summary"><strong>${report.coverage.covered}<small> / ${report.coverage.total}</small></strong><p>项配料已匹配知识库<br><span>另有 ${report.coverage.missing} 项待确认</span></p></div><div class="detail-utilities">${action("edit-food", "核对食品资料")}${action("edit-nutrition", "补充营养表")}${action("family-impact", "查看家庭成员提示")}${action("add-current-basket", rt.state.basket.includes(product.id) ? "已在购物篮 · 查看" : "加入购物篮")}</div></section>`,
      );
    document.querySelector(".detail-notice strong").textContent =
      rt.currentMember().name + "的关注";
  }
  function editIntake() {
    const product = requireProduct();
    if (!product) return;
    const intake = rt.state.intakes[product.id] || { mode: "grams", value: "" };
    sheet(
      "本次食用量",
      `<p class="sheet-copy">${esc(product.name)} · ${esc(product.size)}</p><form id="intake-form"><label class="field-label" for="intake-mode">计量方式</label><select class="single-input" id="intake-mode"><option value="grams">克</option><option value="package">包装份数</option></select>${field("实际食用量", "intake-value", intake.value, 'type="number" min="0.01" step="any" max="100000" required')}<p class="sheet-preview-notice">包装份数需要规格中含有明确克重。计量不充分时会保留待确认提示。</p><button class="primary-button sheet-button" type="submit">保存并重新分析</button></form>${action("reset-intake", "清除本次食用量")}`,
    );
    document.querySelector("#intake-mode").value = intake.mode;
  }
  function editFood() {
    const product = requireProduct();
    if (!product) return;
    sheet(
      "核对食品资料",
      `<form id="edit-food-form">${field("食品名称", "edit-food-name", product.name, 'maxlength="40" required')}${field("包装规格", "edit-food-size", product.size, 'maxlength="40" placeholder="例如，250 g"')}<label class="field-label" for="edit-food-ingredients">完整配料表</label><textarea class="sheet-input" id="edit-food-ingredients" maxlength="5000" required>${esc(product.input.ingredients.join("、"))}</textarea><label class="toggle-row"><span>包装有“可能含有”等致敏提示</span><input id="food-allergen" type="checkbox" ${product.input.hasAllergenAdvisory ? "checked" : ""}></label><label class="field-label" for="folded-ingredients">未展开的复合配料（逐行填写）</label><textarea class="sheet-input compact-input" id="folded-ingredients" maxlength="1000">${esc((product.input.foldedIngredients || []).join("\n"))}</textarea><label class="field-label" for="unknown-ingredients">需额外确认的配料（逐行填写）</label><textarea class="sheet-input compact-input" id="unknown-ingredients" maxlength="1000">${esc((product.input.kbMissing || []).join("\n"))}</textarea><button class="primary-button sheet-button" type="submit">确认并重新分析</button></form><p class="sheet-preview-notice">修改保存在你的本地记录中，请逐字核对当前包装。</p>`,
    );
  }
  function nutritionFields(values = {}) {
    return window.SACNutrition.fields
      .map(([key, name, unit, max]) =>
        field(
          name + "（" + unit + "）",
          "nutrition-" + key,
          values[key] ?? "",
          `type="number" min="0" max="${max}" step="any"`,
        ),
      )
      .join("");
  }
  function editNutrition() {
    const product = requireProduct();
    if (!product) return;
    nutritionProduct = product.id;
    sheet(
      "补充营养表",
      `<p class="sheet-copy">${esc(product.name)}</p><label class="field-label" for="nutrition-photo">拍摄或上传营养表</label><input id="nutrition-photo" type="file" accept="image/*"><p id="nutrition-progress" class="sheet-preview-notice" role="status">图片识别后请核对数值再保存。自动识别支持明确的每 100 克单列营养表。</p><form id="nutrition-form"><label class="field-label" for="nutrition-basis">计量基准</label><select class="single-input" id="nutrition-basis"><option value="per100g">每 100 克</option><option value="perServing">每份</option></select><div class="nutrition-fields">${nutritionFields(product.input.nutrition || {})}</div><p class="sheet-preview-notice">未标明的项目留空。请按营养表原值填写。</p><button class="primary-button sheet-button" type="submit">核对完成并保存</button></form>${action("clear-nutrition", "清除这份营养记录")}`,
    );
    document.querySelector("#nutrition-basis").value =
      product.input.nutrition?.basis || "per100g";
  }
  async function readNutrition(file) {
    if (
      !file ||
      !file.type.startsWith("image/") ||
      file.size > 20 * 1024 * 1024
    ) {
      toast("请选择小于 20 MB 的图片");
      return;
    }
    const generation = ++nutritionGeneration;
    const productId = nutritionProduct;
    const progress = document.querySelector("#nutrition-progress");
    const submit = document.querySelector("#nutrition-form button");
    submit.disabled = true;
    if (nutritionImage) URL.revokeObjectURL(nutritionImage);
    nutritionImage = URL.createObjectURL(file);
    try {
      const result = await rt.recognizeNutrition(nutritionImage, (message) => {
        if (progress.isConnected) progress.textContent = message;
      });
      if (
        generation !== nutritionGeneration ||
        productId !== nutritionProduct ||
        !progress.isConnected
      )
        return;
      // Replace every field together, including missing values from a new label.
      for (const [key] of window.SACNutrition.fields)
        document.querySelector("#nutrition-" + key).value =
          result.values[key] ?? "";
      document.querySelector("#nutrition-basis").value = result.basis;
      progress.textContent =
        "已读取，请对照营养表逐项核对。留空项需要手动补充。";
    } catch (error) {
      if (progress.isConnected)
        progress.textContent = error.message || "未能读取，可以手动填写。";
    } finally {
      if (submit.isConnected) submit.disabled = false;
    }
  }
  function familyImpact() {
    const product = requireProduct();
    if (!product) return;
    sheet(
      "家庭成员提示",
      `<p class="sheet-copy">${esc(product.name)} · 按每个人的关注分别分析</p>${rt.state.members
        .map((member) => {
          const result = rt.analyze(product, member);
          return `<article class="report-card"><h3>${esc(member.name)}</h3><p>${esc(member.interests.join("、") || "尚未设定关注")}</p><strong>${esc(result.verdict.title)}</strong><p>${esc(result.verdict.summary)}</p>${result.attention.map((item) => `<p>${esc(item.name)} · ${esc(item.why)}</p>`).join("")}</article>`;
        })
        .join("")}`,
    );
  }
  function analysisReport() {
    const product = requireProduct();
    if (!product) return;
    const result = rt.analyze(product);
    const report = window.SACGap.detectGaps({
      result,
      input: rt.inputFor(product),
      profile: rt.profile(),
    });
    const conclusion = rt.orchestrator.compose(result, report);
    sheet(
      "完整分析报告",
      `<p class="sheet-copy">${esc(product.name)} · ${esc(rt.currentMember().name)}</p><article class="report-card report-blue"><h3>${esc(result.verdict.title)}</h3><p>${esc(result.verdict.summary)}</p><p>知识库匹配 ${report.coverage.covered} / ${report.coverage.total} 项</p></article><h3 class="library-heading">信息缺口</h3>${report.gaps.map((item) => `<details class="knowledge-card"><summary>${esc(item.title)}</summary><p>${esc(item.detail)}</p><p>${esc(item.remedy || item.why || "")}</p></details>`).join("") || '<p class="sheet-copy">当前分析未列出信息缺口。</p>'}<h3 class="library-heading">配料含量区间推断</h3>${(result.ranges || []).map((item) => `<details class="knowledge-card"><summary>${esc(item.ingredient)} · ${esc(item.lower)}–${esc(item.upper)}%</summary><p>约束强度 ${esc(item.strength)} · ${item.empty ? "约束存在冲突" : "按现有标签约束推断"}</p>${(item.steps || []).map((step) => `<p>${esc(step.text)}</p>`).join("")}</details>`).join("") || '<p class="sheet-copy">现有资料无法形成含量区间。</p>'}<h3 class="library-heading">营养与配料一致性</h3><p class="sheet-copy">${esc(result.consistency?.checked ? "已执行原项目一致性检查" : "现有营养数据不足，尚未完成检查")}</p>${(result.consistency?.issues || []).map((item) => `<p class="sheet-copy">${esc(typeof item === "string" ? item : item.detail || item.message || JSON.stringify(item))}</p>`).join("")}<h3 class="library-heading">规则链与工具记录</h3>${(result.trace || []).map((item) => `<details class="knowledge-card"><summary>${esc(item.rule)} · ${esc(item.name)}</summary><p>${esc(item.level)} · ${esc(item.scope)}</p><pre>${esc(JSON.stringify(item.items, null, 2))}</pre></details>`).join("")}${rt.tools
        .getCalls()
        .slice(-10)
        .map(
          (item) =>
            `<p class="tool-record">${esc(item.name)} · ${item.ok ? "完成" : "待确认"} · ${esc(item.ms)} ms<br>${esc(item.summary)}</p>`,
        )
        .join(
          "",
        )}<p class="sheet-preview-notice">${esc(conclusion.violations.length ? "原有规则自检存在待复核项，可在导出的报告中查看。" : "结论已通过原项目依据链自检。")}</p>${action("export-analysis", "导出这份分析报告")}`,
    );
  }
  function openBasket() {
    sheet(
      "购物篮分析",
      `<p class="sheet-copy">已选 ${rt.state.basket.length} / 12 件。按当前成员${esc(rt.currentMember().name)}的关注分析。</p><div id="basket-list">${
        rt.state.basket
          .map((id) => {
            const item = rt.getProduct(id);
            return `<div class="basket-row"><span>${esc(item.name)}</span><button class="text-button" data-remove-basket="${esc(id)}" aria-label="移除${esc(item.name)}">移除</button></div>`;
          })
          .join("") ||
        '<p class="sheet-empty">打开食品详情，即可加入购物篮。</p>'
      }</div>${rt.state.basket.length ? action("analyze-basket", "分析购物篮", true) : ""}${action("choose-basket-product", "添加食品")}<div id="basket-report"></div>`,
    );
  }
  function analyzeBasket() {
    const call = rt.basketReport();
    if (!call.ok) {
      toast(call.error);
      return;
    }
    const data = call.data;
    document.querySelector("#basket-report").innerHTML =
      `<h3 class="library-heading">本次分析</h3>${(data.items || []).map((item) => `<article class="report-card"><h3>${esc(item.name || item.product?.name || "食品")}</h3><p>${esc(item.result?.verdict?.summary || item.summary || "")}</p>${(item.result?.attention || []).map((finding) => `<p>${esc(finding.name)} · ${esc(finding.why)}</p>`).join("")}</article>`).join("")}<details class="knowledge-card"><summary>查看交叉提示与原始分析数据</summary><pre>${esc(JSON.stringify({ matrix: data.matrix, carries: data.carries, summary: data.summary }, null, 2))}</pre></details><p class="sheet-preview-notice">交叉提示依据所选标签中的明确文字产生，具体含义以原分析记录为准。</p>`;
  }
  function openConversation() {
    const product = rt.getProduct();
    const turns = rt.state.turns.filter(
      (turn) =>
        turn.memberId === rt.state.activeMember &&
        (!product || turn.productId === product.id),
    );
    sheet(
      "对话记录",
      `<p class="sheet-copy">${esc(rt.currentMember().name)}${product ? " · " + esc(product.name) : ""}</p>${turns.map((turn) => `<article class="conversation-turn"><h3>${esc(turn.question)}</h3><p>${esc(turn.answer)}</p><small>${esc(turn.channel)}</small>${turn.evidence?.length ? `<details><summary>查看依据</summary>${turn.evidence.map((item) => `<p>${esc(typeof item === "string" ? item : JSON.stringify(item))}</p>`).join("")}</details>` : ""}</article>`).join("") || '<p class="sheet-empty">在 AI 页面提问后，会保留最近的对话。</p>'}${action("clear-conversation", "清空当前账户的对话记录")}`,
    );
  }
  function download(name, data) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function confirmAction(title, message, callback) {
    sheet(
      title,
      `<p class="sheet-copy">${esc(message)}</p>${action("confirm-action", "确认", true)}${action("cancel-action", "取消")}`,
    );
    document.querySelector("#confirm-action").onclick = callback;
    document.querySelector("#cancel-action").onclick = () =>
      sheetDialog.close();
  }
  function openData() {
    sheet(
      "资料与隐私",
      `<p class="sheet-copy">在这里备份或清除个人资料。</p>${action("export-workspace", "备份我的资料")}<label class="field-label" for="import-workspace">恢复以前备份的资料</label><input id="import-workspace" type="file" accept="application/json,.json"><p id="import-status" class="sheet-preview-notice" role="status"></p>${action("clear-view-history", "清空浏览记录")}${action("clear-saved-favorites", "清空收藏")}${action("clear-workspace", "清除我的资料")}`,
    );
  }
  async function importData(file) {
    const status = document.querySelector("#import-status");
    try {
      if (!file || file.size > 3 * 1024 * 1024)
        throw new Error("请选择小于 3 MB 的档案文件");
      const data = JSON.parse(await file.text());
      if (
        data.format !== "nuvia-illustration-data" ||
        data.version !== 1 ||
        !Array.isArray(data.workspace?.members) ||
        !data.records ||
        !Array.isArray(data.records.customProducts)
      )
        throw new Error("文件格式无法识别，请选择本版导出的档案");
      const raw = JSON.stringify(data);
      confirmAction("导入档案", "将以文件内容替换当前账户的资料。", () => {
        const validated = JSON.parse(raw);
        const workspaceKey =
          (window.accountPrefix || "") + "nuvia.workspace.v1";
        const oldWorkspace = localStorage.getItem(workspaceKey);
        const oldRecords = localStorage.getItem(stateKey);
        try {
          localStorage.setItem(
            workspaceKey,
            JSON.stringify(validated.workspace),
          );
          localStorage.setItem(stateKey, JSON.stringify(validated.records));
        } catch {
          for (const [key, oldValue] of [
            [workspaceKey, oldWorkspace],
            [stateKey, oldRecords],
          ]) {
            if (oldValue == null) localStorage.removeItem(key);
            else localStorage.setItem(key, oldValue);
          }
          toast("本地空间不足，导入未完成");
          return;
        }
        location.reload();
      });
    } catch (error) {
      if (status?.isConnected) status.textContent = error.message;
    }
  }
  async function searchOnline() {
    const query = searchInput.value.trim().slice(0, 80);
    if (!query) return;
    sheet(
      "联网查询食品",
      `<p class="sheet-copy">在 Open Food Facts 查询「${esc(query)}」</p><p id="barcode-error" class="form-error" role="status">正在查询…</p><div id="online-food-results" class="sheet-list"></div>`,
    );
    const output = document.querySelector("#online-food-results");
    const error = document.querySelector("#barcode-error");
    try {
      const params = new URLSearchParams({
        search_terms: query,
        search_simple: "1",
        action: "process",
        json: "1",
        page_size: "6",
        fields: "code,product_name,product_name_zh",
      });
      const response = await fetch(
        "https://world.openfoodfacts.org/cgi/search.pl?" + params,
        { signal: AbortSignal.timeout(15000), credentials: "omit" },
      );
      if (!response.ok) throw new Error("联网查询暂不可用，可以拍摄配料表");
      const data = await response.json();
      if (!output.isConnected) return;
      const found = (Array.isArray(data.products) ? data.products : [])
        .filter((item) => /^\d{8,14}$/.test(item.code))
        .slice(0, 6);
      error.textContent = found.length
        ? "外部记录需要核对当前包装。"
        : "没有找到完整记录，可以拍摄或手动输入配料表。";
      output.innerHTML = found
        .map(
          (item) =>
            `<button class="recent-item" data-online-barcode="${esc(item.code)}"><img src="assets/jar-illustration.svg" alt=""><div><strong>${esc(item.product_name_zh || item.product_name || item.code)}</strong><p>Open Food Facts · 待核对</p></div>${icon("chevronRight")}</button>`,
        )
        .join("");
    } catch (reason) {
      if (error.isConnected)
        error.textContent =
          reason.name === "TimeoutError"
            ? "查询超时，可以拍摄配料表"
            : reason.message;
    }
  }
  async function onlineBarcode(code, button) {
    if (!/^\d{8,14}$/.test(code)) return;
    const error = document.querySelector("#barcode-error");
    const existing = foodCatalog.find(code);
    if (existing) return window.NuviaIntegration.showProduct(existing.id);
    button.disabled = true;
    error.textContent = "正在查询配料…";
    try {
      const response = await fetch(
        "https://world.openfoodfacts.org/api/v2/product/" +
          code +
          ".json?fields=code,product_name,product_name_zh,ingredients_text,ingredients_text_zh,ingredients_text_en,quantity,nutriments",
        { signal: AbortSignal.timeout(15000), credentials: "omit" },
      );
      if (!response.ok) throw new Error("联网查询暂不可用，请拍摄配料表");
      const data = await response.json();
      if (!error?.isConnected || !sheetDialog.open || !button.isConnected) return;
      const item = data.status === 1 && data.product;
      if (!foodCatalog.key(code) || foodCatalog.key(item?.code || data.code) !== foodCatalog.key(code))
        throw new Error("没有查到匹配的配料，请拍摄配料表");
      const text =
        item &&
        (item.ingredients_text_zh ||
          item.ingredients_text_en ||
          item.ingredients_text);
      if (typeof text !== "string" || !text.trim())
        throw new Error("该条码没有完整配料记录，可以拍摄配料表");
      const ingredients = window.SACOCR.splitTopLevel(text)
        .map((value) => value.trim())
        .filter(Boolean);
      if (
        !ingredients.length ||
        ingredients.length > 120 ||
        ingredients.some((value) => value.length > 200)
      )
        throw new Error("配料记录需进一步核对，请手动输入");
      const name = String(
        item.product_name_zh || foodCatalog.nameFor(code) || item.product_name || "条码食品 " + code,
      ).slice(0, 40);
      const id = "custom-" + crypto.randomUUID();
      const record = {
        id,
        code,
        name,
        kind: "条码记录",
        category: "pantry",
        size: String(item.quantity || "规格未提供").slice(0, 40),
        art: "biscuit",
        color: "nut",
        ingredients: ingredients.join("、"),
        source: "Open Food Facts",
        sourceUrl: "https://world.openfoodfacts.org/product/" + code,
        verified: false,
        input: {
          product: { name, size: item.quantity || "" },
          ingredients,
          nutrition: null,
          hasAllergenAdvisory: /可能含|may contain/i.test(text),
        },
      };
      products.push(record);
      const nutrients = item.nutriments || {};
      const nutrition = { basis: "per100g" };
      for (const [key, offKey, factor] of [
        ["sugar", "sugars_100g", 1],
        ["sodium", "sodium_100g", 1000],
        ["protein", "proteins_100g", 1],
        ["fat", "fat_100g", 1],
        ["carb", "carbohydrates_100g", 1],
        ["energy", "energy-kj_100g", 1],
      ]) {
        if (
          typeof nutrients[offKey] === "number" &&
          Number.isFinite(nutrients[offKey])
        )
          nutrition[key] = Number((nutrients[offKey] * factor).toFixed(3));
      }
      rt.setOverride(id, { nutrition });
      persist();
      renderProducts();
      window.NuviaIntegration.showProduct(id);
    } catch (reason) {
      if (error?.isConnected) {
        error.textContent =
          reason.name === "TimeoutError"
            ? "查询超时，可以拍摄或手动输入配料表"
            : reason instanceof TypeError
              ? "网络暂不可用，可以拍摄或手动输入配料表。"
              : reason.message;
      }
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }
  async function readBarcode(file) {
    if (
      !file ||
      !file.type.startsWith("image/") ||
      file.size > 20 * 1024 * 1024
    ) {
      toast("请选择小于 20 MB 的条码图片");
      return;
    }
    const error = document.querySelector("#barcode-error");
    const reader = document.querySelector("#barcode-reader");
    reader.hidden = false;
    error.textContent = "正在识别条码…";
    try {
      await window.SACBarcode.stop();
      const result = await window.SACBarcode.scanFile(file, "barcode-reader");
      if (!error.isConnected || !sheetDialog.open) return;
      const code = window.SACBarcode.normalizeCode(
        result.code || result.text || result,
      );
      if (!/^\d{8,14}$/.test(code)) throw new Error("没有读到有效商品条码");
      document.querySelector("#barcode-value").value = code;
      document.querySelector("#barcode-form").requestSubmit();
    } catch (reason) {
      if (error.isConnected)
        error.textContent = "未读到商品条码，可以直接输入编号。";
    } finally {
      if (reader.isConnected) {
        reader.hidden = true;
        const scan = document.querySelector("#start-barcode");
        scan.disabled = false;
        scan.textContent = "打开相机扫码";
        document.querySelector("#barcode-photo").value = "";
      }
    }
  }
  function openGuide() {
    sheet(
      "使用帮助",
      '<article class="report-card report-blue"><h3>从食品开始</h3><p>首页按类型左右浏览，也可以搜索、扫描条码、拍摄配料表或手动输入。</p></article><article class="report-card"><h3>核对后再分析</h3><p>图片识别后先核对文字。食品详情中可以修改规格、配料、营养表和本次食用量，查看分析说明。</p></article><article class="report-card"><h3>为不同成员设置关注</h3><p>在“家庭成员”中切换当前成员，再设置健康关注。食品详情可查看这款食品对不同成员的提示。</p></article><article class="report-card"><h3>与 AI 继续聊</h3><p>选择食品后提问。打开相机可以定格识别配料表，核对后继续问答。</p></article>',
    );
  }
  function paintTurn(turn) {
    if (!turn) {
      document.querySelector("#ai-evidence").innerHTML = "";
      document.querySelector("#ai-gap").innerHTML = "";
      return;
    }
    document.querySelector("#ai-evidence").innerHTML = turn.evidence?.length
      ? `<details><summary>回答依据</summary>${turn.evidence.map((item) => `<p>${esc(typeof item === "string" ? item : JSON.stringify(item))}</p>`).join("")}</details>`
      : "";
  }
  function paintGap(step) {
    const action = step?.action;
    document.querySelector("#ai-gap").innerHTML =
      step?.type === "question" && action
        ? `<details><summary>补充资料可以继续分析</summary><p>${esc(action.question || action.title || action.why || "可以补充当前食品资料")}</p>${(action.options || []).map((option) => `<button data-gap-choice="${esc(option.value)}" data-gap-id="${esc(action.gapId)}">${esc(option.label)}</button>`).join("")}${action.gapId?.includes("NUTRITION") ? '<button id="gap-nutrition">补充营养表</button>' : action.gapId === "G-INTAKE" ? '<button id="gap-intake">设置食用量</button>' : ""}</details>`
        : "";
  }
  const actions = {
    "online-food-search": searchOnline,
    "profile-edit-self": () => editMember("self"),
    "family-settings": openFamily,
    "profile-family-open": openFamily,
    "custom-interest": customInterest,
    "intent-settings": openIntent,
    "model-settings": openService,
    "ai-service": openService,
    "select-ai-product": chooseProduct,
    "edit-intake": editIntake,
    "edit-food": editFood,
    "edit-nutrition": editNutrition,
    "gap-nutrition": editNutrition,
    "gap-intake": editIntake,
    "family-impact": familyImpact,
    "open-analysis-report": analysisReport,
    "basket-settings": openBasket,
    "home-basket": openBasket,
    "analyze-basket": analyzeBasket,
    "data-settings": openData,
    "usage-guide": openGuide,
    "ai-conversation": openConversation,
    "stop-ai-answer": () => {
      rt.stopAnswer();
      window.NuviaRealtime?.stop?.(true);
      toast("已停止回答与实时通话");
    },
    "llm-test-btn": testLlmConnection,
    "llm-toggle-key": () => {
      const input = document.querySelector("#llm-api-key");
      const btn = document.querySelector("#llm-toggle-key");
      if (!input || !btn) return;
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.textContent = reveal ? "隐藏" : "显示";
    },
    "add-current-basket": () => {
      const item = requireProduct();
      if (!item) return;
      rt.setBasket(rt.state.basket.concat(item.id));
      openBasket();
    },
    "choose-basket-product": () => {
      chooseProduct();
      document.querySelector("#ai-food-list").dataset.basket = "true";
    },
    "recognize-frame": () => {
      const url =
        frozen && frozenFrame.src
          ? frozenFrame.src
          : mediaOwner === "ai"
            ? capture(cameraVideo)
            : null;
      if (!url) {
        toast("请先开启相机，或上传配料表图片");
        return;
      }
      imagePreview(url, "核对当前画面");
    },
    "reset-intake": () => {
      const id = rt.state.currentId;
      rt.setIntake(id, null);
      refreshDetail(id);
    },
    "clear-nutrition": () => {
      const id = rt.state.currentId;
      rt.setOverride(id, { nutrition: null });
      refreshDetail(id);
    },
    "delete-member": () => {
      const id = document.querySelector("#edit-member-form").dataset.memberId;
      clearMemberPreview();
      confirmAction("删除家庭成员", "删除该成员及其关注设置。", () => {
        rt.removeMember(id);
        openFamily();
      });
    },
    "apply-intent": () => {
      if (!pendingIntent) return;
      rt.mergeInterests(
        pendingIntent.interests.map((item) => item.name),
        pendingIntent.clarify,
      );
      if (pendingIntent.intake && rt.state.currentId)
        rt.setIntake(rt.state.currentId, pendingIntent.intake);
      sheetDialog.close();
      goPage("profile");
      toast("已更新当前成员的设置");
    },
    "export-workspace": () => download("Nuvia-档案.json", rt.exportData()),
    "export-analysis": () => {
      const product = requireProduct();
      if (product)
        download("Nuvia-分析报告.json", {
          product,
          profile: rt.profile(),
          input: rt.inputFor(product),
          analysis: rt.analyze(product),
          tools: rt.tools.getCalls(),
        });
    },
    "clear-conversation": () =>
      confirmAction("清空对话记录", "将清空当前账户的全部对话记录。", () => {
        rt.clearTurns();
        openConversation();
      }),
    "clear-view-history": () =>
      confirmAction("清空浏览记录", "将清空当前账户的浏览记录。", () => {
        history = [];
        persist();
        renderProfile();
        openData();
      }),
    "clear-saved-favorites": () =>
      confirmAction("清空收藏", "将清空当前账户的收藏。", () => {
        favorites = [];
        persist();
        renderProfile();
        renderProducts();
        openData();
      }),
    "clear-workspace": () =>
      confirmAction(
        "清除当前档案",
        "将删除当前账户的家庭成员、食品、关注、收藏和对话记录。",
        () => {
          const prefix = window.accountPrefix || "";
          for (const key of [
            stateKey,
            prefix + "nuvia.workspace.v1",
            prefix + "sac.session.v1",
          ])
            localStorage.removeItem(key);
          location.reload();
        },
      ),
  };
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (actions[button.id]) actions[button.id]();
    if (button.dataset.llmPreset) {
      applyPresetToForm(button.dataset.llmPreset);
      const statusEl = document.querySelector("#llm-test-status");
      if (statusEl) statusEl.hidden = true;
    }
    if (button.dataset.fillModel) {
      const input = document.querySelector("#llm-model");
      if (input) input.value = button.dataset.fillModel;
    }
    if (button.dataset.fillRtModel) {
      const input = document.querySelector("#llm-rt-model");
      if (input) input.value = button.dataset.fillRtModel;
    }
    if (button.dataset.onlineBarcode)
      onlineBarcode(button.dataset.onlineBarcode, button);
    if (button.dataset.member) {
      rt.setMember(button.dataset.member);
      openFamily();
    }
    if (button.dataset.editMember) editMember(button.dataset.editMember);
    if (button.dataset.removeInterest) {
      preferences = preferences.filter(
        (name) => name !== button.dataset.removeInterest,
      );
      rt.notifyChanged();
    }
    if (button.dataset.aiFood) {
      const id = button.dataset.aiFood;
      if (document.querySelector("#ai-food-list")?.dataset.basket === "true") {
        rt.setBasket(rt.state.basket.concat(id));
        openBasket();
        return;
      }
      contextProduct = rt.getProduct(id);
      rt.setProduct(contextProduct);
      sheetDialog.close();
      goPage("ai");
      document.querySelector("#answer-text").textContent =
        `已选择「${contextProduct.name}」，可以继续问它的配料与营养信息。`;
      paintTurn(null);
    }
    if (button.dataset.removeBasket) {
      rt.setBasket(
        rt.state.basket.filter((id) => id !== button.dataset.removeBasket),
      );
      openBasket();
    }
    if (button.dataset.gapChoice) {
      rt.respondToGap(button.dataset.gapChoice);
      rt.answer("结合我的关注重新看一下");
    }
  });
  document.addEventListener("submit", async (event) => {
    const form = event.target;
    const supported = [
      "add-member-form",
      "edit-member-form",
      "custom-interest-form",
      "intent-form",
      "intake-form",
      "edit-food-form",
      "nutrition-form",
      "llm-config-form",
    ];
    if (!supported.includes(form.id)) return;
    event.preventDefault();
    const value = (id) => document.querySelector("#" + id).value.trim();
    try {
      if (form.id === "add-member-form") {
        rt.addMember(value("member-name"));
        openFamily();
      }
      if (form.id === "edit-member-form") {
        const name = value("edit-member-name");
        if (
          !name ||
          rt.state.members.some(
            (member) =>
              member.id !== form.dataset.memberId && member.name === name,
          )
        )
          throw new Error("请输入一个不同的成员称呼");
        let avatar;
        const file = document.querySelector("#member-avatar").files[0];
        if (file) {
          if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)
            throw new Error("请选择小于 10 MB 的头像图片");
          const url = URL.createObjectURL(file);
          try {
            const image = await window.SACImage.loadImage(url);
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 160;
            const side = Math.min(image.naturalWidth, image.naturalHeight);
            canvas
              .getContext("2d")
              .drawImage(
                image,
                (image.naturalWidth - side) / 2,
                (image.naturalHeight - side) / 2,
                side,
                side,
                0,
                0,
                160,
                160,
              );
            avatar = canvas.toDataURL("image/jpeg", 0.85);
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        if (!form.isConnected) return;
        rt.updateMember(form.dataset.memberId, {
          name,
          ...(avatar ? { avatar } : {}),
        });
        openFamily();
      }
      if (form.id === "custom-interest-form") {
        const checked = rt.engine.validateCustomInterest(
          value("interest-name"),
        );
        if (checked.error) throw new Error(checked.error);
        rt.mergeInterests([checked.name]);
        sheetDialog.close();
        toast("已添加关注");
      }
      if (form.id === "intent-form") {
        const output = document.querySelector("#intent-result");
        const submit = form.querySelector("button");
        submit.disabled = true;
        output.textContent = "正在识别…";
        try {
          const intent = await rt.parseIntent(value("intent-text"));
          if (!output.isConnected) return;
          pendingIntent = intent;
          output.innerHTML = `<p class="sheet-copy">${esc(intent.interests.map((item) => item.name).join("、") || "未识别出本人明确关注项")}${intent.intake ? " · " + esc(intent.intake.value) + (intent.intake.mode === "grams" ? " 克" : " 份") : ""}</p>${(intent.notes || []).map((note) => `<p class="sheet-preview-notice">${esc(note)}</p>`).join("")}${intent.interests.length || intent.intake ? action("apply-intent", "确认应用", true) : ""}`;
        } finally {
          if (submit.isConnected) submit.disabled = false;
        }
      }
      if (form.id === "intake-form") {
        const id = rt.state.currentId;
        rt.setIntake(id, {
          mode: value("intake-mode"),
          value: Number(value("intake-value")),
        });
        refreshDetail(id);
      }
      if (form.id === "edit-food-form") {
        const ingredients = window.SACOCR.splitTopLevel(
          value("edit-food-ingredients"),
        ).filter(Boolean);
        if (
          !ingredients.length ||
          ingredients.length > 120 ||
          ingredients.some((item) => item.length > 200)
        )
          throw new Error("请检查完整配料名称与分隔符");
        const id = rt.state.currentId;
        rt.setOverride(id, {
          image: {
            confidence: 1,
            quality: { blur: false, glare: false, smallText: false },
          },
          name: value("edit-food-name"),
          size: value("edit-food-size"),
          ingredients,
          hasAllergenAdvisory: document.querySelector("#food-allergen").checked,
          foldedIngredients: value("folded-ingredients")
            .split(/\n/)
            .filter(Boolean),
          kbMissing: value("unknown-ingredients").split(/\n/).filter(Boolean),
        });
        refreshDetail(id);
      }
      if (form.id === "nutrition-form") {
        const nutrition = { basis: value("nutrition-basis") };
        for (const [key, , , max] of window.SACNutrition.fields) {
          const raw = value("nutrition-" + key);
          if (!raw) continue;
          const amount = Number(raw);
          if (!Number.isFinite(amount) || amount < 0 || amount > max)
            throw new Error("请检查营养数值与单位");
          nutrition[key] = amount;
        }
        if (
          nutrition.sugar != null &&
          nutrition.carb != null &&
          nutrition.sugar > nutrition.carb
        )
          throw new Error("糖数值大于碳水化合物，请核对原表");
        const id = nutritionProduct;
        rt.setOverride(id, {
          nutrition: Object.keys(nutrition).length > 1 ? nutrition : null,
        });
        refreshDetail(id);
      }
      if (form.id === "llm-config-form") {
        const saveBtn = document.querySelector("#llm-save-btn");
        const statusEl = document.querySelector("#llm-test-status");
        const errEl = document.querySelector("#llm-form-error");
        if (errEl) errEl.textContent = "";
        if (saveBtn) saveBtn.disabled = true;
        try {
          const payload = collectLlmFormPayload();
          const res = await fetch("/api/llm/config", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            cache: "no-store",
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            throw new Error(data.message || "保存配置失败");
          }
          llmConfigCache = data.config;
          window.NuviaRealtime?.stop?.(true);
          const refreshed = await rt.refreshService({
            autoEnable: Boolean(data.status?.enabled),
          });
          if (!form.isConnected) return;
          applyPresetToForm(
            data.config.preset === "zhipu" ? "zhipu" : "dashscope",
          );
          paintService();
          if (statusEl) {
            statusEl.hidden = false;
            statusEl.className = refreshed.enabled
              ? "llm-test-status is-ok"
              : "llm-test-status is-pending";
            statusEl.textContent = refreshed.enabled
              ? `已保存并启用 ${refreshed.presetLabel}（${refreshed.model}）`
              : "配置已保存（尚未填写 API Key，当前仍为本地模式）";
          }
          toast(
            refreshed.enabled
              ? `已切换至 ${refreshed.presetLabel}`
              : "配置已保存",
          );
        } finally {
          if (saveBtn?.isConnected) saveBtn.disabled = false;
        }
      }
    } catch (error) {
      const errorNode = form.querySelector('[role="alert"]');
      if (errorNode) errorNode.textContent = error.message;
      else toast(error.message || "操作未完成，请检查输入");
    }
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "member-avatar")
      previewMemberAvatar(event.target.files[0]);
    if (event.target.id === "cloud-enabled") {
      rt.setCloudEnabled(event.target.checked);
      paintService();
    }
    if (event.target.id === "tts-enabled") {
      rt.state.tts = event.target.checked;
      rt.save();
      if (!rt.state.tts) rt.stopAnswer();
    }
    if (event.target.id === "barcode-photo") readBarcode(event.target.files[0]);
    if (event.target.id === "nutrition-photo")
      readNutrition(event.target.files[0]);
    if (event.target.id === "import-workspace")
      importData(event.target.files[0]);
    if (event.target.id === "catalog-sort") {
      const mode = event.target.value;
      const rank = (item) =>
        mode === "length"
          ? rt.present(item).input.ingredients.length
          : rt.present(item).input.nutrition?.basis === "per100g"
            ? (rt.present(item).input.nutrition?.[mode] ?? Infinity)
            : Infinity;
      const initial = new Map(
        initialProductIds.map((id, index) => [id, index]),
      );
      products.sort(
        mode === "match"
          ? (a, b) =>
              (initial.get(a.id) ?? 10000) - (initial.get(b.id) ?? 10000)
          : (a, b) => rank(a) - rank(b),
      );
      renderProducts();
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "ai-food-search")
      renderFoodChoices(event.target.value);
  });
  window.addEventListener("nuvia:workspace", paintWorkspace);
  window.addEventListener("nuvia:context", paintWorkspace);
  window.addEventListener("nuvia:service", paintService);
  window.addEventListener("nuvia:turn", (event) => paintTurn(event.detail));
  window.addEventListener("nuvia:gap", (event) => paintGap(event.detail));
  sheetDialog.addEventListener("close", () => {
    clearMemberPreview();
    nutritionGeneration++;
    if (nutritionImage) {
      URL.revokeObjectURL(nutritionImage);
      nutritionImage = "";
    }
  });
  window.NuviaFeatures = {
    enhanceDetail,
    openService,
    openFamily,
    analysisReport,
    openBasket,
    openData,
  };
  if ("serviceWorker" in navigator)
    window.addEventListener("load", () =>
      navigator.serviceWorker.register("sw.js").catch(() => {}),
    );
  paintWorkspace();
  paintService();
})();
