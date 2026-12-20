/* Product detail navigation and React Bits Signal Orb integration. */
(function () {
  "use strict";
  const dialog = document.querySelector("#detail-dialog");
  const rt = window.NuviaRuntime;
  const esc = window.escapeHTML;
  const mainOrb = window.NuviaSignalOrb?.mount(document.querySelector("#ai-signal-orb"), {
    state: "idle", color: "#526de7", highlight: "#f9fcff", intensity: 1.25,
  });
  let detailOrb = null;
  let pendingQuestion = "";
  let replyTimer = 0;

  function setOrbState(state) {
    mainOrb?.setState(state);
    detailOrb?.setState(state);
    const label = document.querySelector("#ai-signal-orb");
    if (label) label.setAttribute("aria-label", `AI ${state === "listening" ? "正在聆听" : state === "thinking" ? "正在思考" : state === "speaking" ? "正在回答" : "待机"}状态动画`);
  }
  function currentProduct() {
    return dialog.open ? rt.getProduct() : null;
  }
  function renderTurns() {
    const target = dialog.querySelector(".detail-ai-turns");
    const product = currentProduct();
    if (!target || !product) return;
    const turns = rt.state.turns.filter(turn => turn.productId === product.id && turn.memberId === rt.state.activeMember);
    target.innerHTML = turns.length
      ? turns.map(turn => `<article class="detail-ai-exchange"><p class="detail-ai-question">${esc(turn.question)}</p><div class="detail-ai-reply"><span class="detail-ai-reply-label">Nuvia · ${esc(turn.channel || "本地规则")}</span><p>${esc(turn.answer)}</p>${turn.evidence?.length ? `<details><summary>查看回答依据</summary>${turn.evidence.map(item => `<p>${esc(item)}</p>`).join("")}</details>` : ""}</div></article>`).join("")
      : '<div class="detail-ai-empty">可以从上面的话题开始，也可以直接问这款食品。</div>';
    if (pendingQuestion) target.insertAdjacentHTML("beforeend", `<article class="detail-ai-exchange"><p class="detail-ai-question">${esc(pendingQuestion)}</p><div class="detail-ai-reply is-pending"><span class="detail-ai-reply-label">Nuvia</span><p>正在结合商品资料回答…</p></div></article>`);
  }
  const familyChecks = {
    "U-020": ["致敏原提示", "现有配料表未列出“可能含有”或“同线生产”提示，仍无法排除交叉接触。"],
    "U-050": ["部分配料资料不全", "有些配料缺少可靠资料，暂时无法判断是否涉及关注项。"],
    "U-060": ["含量数据不一致", "配料顺序和营养数据无法相互印证，暂时无法估算含量。"],
    "U-070": ["含量为估算值", "部分含量来自经验估算，包装上没有标明具体数值。"],
    "U-090": ["实际食用量", "暂按吃完一整份估算，可能高于实际摄入量。"],
  };

  function familyRow({ member, interests, result, count }, expanded) {
    const alerts = result?.attention || [];
    const checks = result?.uncertainties || [];
    const tone = !result ? "missing" : result.verdict.level === "high" ? "warn-high" : count ? "warn-mid" : "";
    const status = !result ? "未设置" : !count && result.status !== "ok" ? "待确认" : alerts.length ? `${count} 项提示` :
      count ? `${count} 项待核对` : "暂无提示";
    const notes = alerts.map(item => [item.name, item.why]);
    notes.push(...checks.map(item => familyChecks[item.id] || [item.name, item.detail]));
    let explanation = "";
    if (!result) explanation = "在家庭档案中为这位成员选择关注项，即可查看相关提示。";
    else if (result.status !== "ok") explanation = result.verdict.summary;
    else if (!count) explanation = "现有资料中未发现与关注项相关的配料，请以实物包装为准。";
    const avatar = member.avatar ? `<img src="${esc(member.avatar)}" alt="">` : esc(Array.from(member.name)[0]);
    const panelId = `family-notes-${member.id}`;
    return `<div class="detail-metric family-row${expanded ? " is-open" : ""}">
      <button type="button" class="detail-metric-trigger" data-metric-toggle aria-expanded="${expanded}" aria-controls="${panelId}">
        <span class="detail-family-avatar" aria-hidden="true">${avatar}</span>
        <span class="detail-metric-titles">
          <strong>${esc(member.name)}</strong>
          ${interests.length ? `<small class="detail-metric-sub">${esc(interests.join("、"))}</small>` : ""}
        </span>
        <span class="detail-metric-value">${status}</span>
        <span class="detail-metric-dot ${tone}" aria-hidden="true"></span>
        <span class="detail-metric-chev">${icon("chevronDown")}</span>
      </button>
      <div class="detail-metric-collapse" id="${panelId}">
        <div class="detail-metric-inner"><div class="detail-metric-panel">
          ${explanation ? `<p>${esc(explanation)}</p>` : ""}
          ${notes.map(([name, detail], index) => `<div class="family-note">
            <h3>${esc(name)}${alerts.length && checks.length ? `<small>${index < alerts.length ? "需关注" : "待核对"}</small>` : ""}</h3>
            <p>${esc(detail)}</p>
          </div>`).join("")}
        </div></div>
      </div>
    </div>`;
  }

  function renderFamily() {
    const target = dialog.querySelector(".detail-family-view");
    const product = currentProduct();
    if (!target || !product) return;
    const reports = rt.state.members.map(member => {
      const { interests } = rt.profile(member);
      const result = interests.length ? rt.analyze(product, member) : null;
      const count = (result?.attention?.length || 0) + (result?.uncertainties?.length || 0);
      return { member, interests, result, count };
    });
    const flagged = reports.filter(report => report.count);
    const unset = reports.filter(report => !report.result).length;
    const openId = target.querySelector('[aria-expanded="true"]')?.getAttribute("aria-controls");
    const first = target.childElementCount ? null : flagged[0];
    const rows = reports.map(report => familyRow(report,
      report === first || openId === `family-notes-${report.member.id}`)).join("");
    const caption = unset ? `${unset} 位成员尚未设置关注项` : "根据每位成员的关注项分别核对";
    target.innerHTML = `<div class="detail-score family-overview">
      <span class="detail-score-dot is-data"></span>
      <strong>${flagged.length}<small>/${reports.length}</small></strong>
      <span class="detail-score-copy">
        <b>有提示或待核对的成员</b><small>${caption}</small>
        <span class="detail-score-track" aria-hidden="true"><i class="is-ready" style="--target-w:${100 * flagged.length / reports.length}%"></i></span>
      </span>
    </div>
    <div class="detail-body">
      <div class="detail-metrics-heading"><h2>家庭成员</h2>
        <button type="button" class="detail-family-manage" data-detail-family-manage>管理档案 ${icon("chevronRight")}</button>
      </div>
      <div class="detail-metrics">${rows}</div>
    </div>`;
  }
  function renderStatus() {
    const el = dialog.querySelector(".detail-ai-status");
    if (!el) return;
    el.textContent = rt.isCloudEnabled() ? "已连接现有 AI · 结合当前食品资料" : "本地规则回答 · 云端 AI 未开启";
  }
  function activate(name) {
    if (!dialog.open || !["score", "ai", "family"].includes(name)) return;
    dialog.querySelectorAll("[data-detail-view]").forEach(view => { view.hidden = view.dataset.detailView !== name; });
    dialog.querySelectorAll(".detail-tabs [data-detail-tab]").forEach(button => {
      const active = button.dataset.detailTab === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    if (name === "ai") { renderStatus(); renderTurns(); }
    if (name === "family" && !dialog.querySelector(".family-overview")) renderFamily();
    if (name !== "ai" && pendingQuestion) { rt.stopAnswer(); pendingQuestion = ""; setOrbState("idle"); }
    dialog.scrollTop = 0;
  }
  async function ask(question) {
    const clean = String(question || "").trim();
    if (!clean || pendingQuestion || !currentProduct()) return;
    pendingQuestion = clean;
    renderTurns();
    setOrbState("thinking");
    const form = dialog.querySelector(".detail-ai-form");
    const input = form?.querySelector("input");
    if (input) input.value = "";
    if (form) form.querySelector("button").disabled = true;
    const beforeCount = rt.state.turns.length;
    try {
      await rt.answer(clean);
    } catch {
      const status = dialog.querySelector(".detail-ai-status");
      if (status) status.textContent = "暂时无法回答，请稍后再试。";
    } finally {
      pendingQuestion = "";
      if (form?.isConnected) form.querySelector("button").disabled = false;
      renderTurns();
      if (rt.state.turns.length > beforeCount && dialog.querySelector('[data-detail-view="ai"]:not([hidden])')) {
        setOrbState("speaking");
        clearTimeout(replyTimer);
        replyTimer = setTimeout(() => setOrbState("idle"), 2200);
      } else setOrbState("idle");
    }
  }
  dialog.addEventListener("click", event => {
    const tab = event.target.closest("[data-detail-tab]");
    if (tab) { activate(tab.dataset.detailTab); return; }
    const suggestion = event.target.closest("[data-detail-suggest]");
    if (suggestion) { ask(suggestion.dataset.detailSuggest); return; }
    if (event.target.closest("[data-detail-family-manage]")) window.NuviaFeatures?.openFamily();
  });
  dialog.addEventListener("submit", event => {
    if (!event.target.matches(".detail-ai-form")) return;
    event.preventDefault();
    ask(event.target.elements.question.value);
  });
  dialog.addEventListener("close", () => {
    rt.stopAnswer();
    detailOrb?.destroy(); detailOrb = null;
    pendingQuestion = "";
    setOrbState("idle");
  });
  window.addEventListener("nuvia:detail-open", () => {
    detailOrb?.destroy();
    detailOrb = window.NuviaSignalOrb?.mount(dialog.querySelector(".detail-ai-orb"), {
      state: "idle", color: "#526de7", highlight: "#ffffff", intensity: 1.25,
    });
    renderStatus(); renderTurns();
  });
  window.addEventListener("nuvia:turn", () => {
    renderTurns();
    if (!pendingQuestion && document.querySelector("#ai-page:not([hidden])")) {
      setOrbState("speaking");
      clearTimeout(replyTimer);
      replyTimer = setTimeout(() => setOrbState("idle"), 2200);
    }
  });
  window.addEventListener("nuvia:workspace", () => { if (dialog.open && dialog.querySelector(".family-overview")) renderFamily(); });
  window.addEventListener("nuvia:service", renderStatus);
  const mic = document.querySelector("#mic-button");
  if (mic) new MutationObserver(() => { if (mic.classList.contains("listening")) setOrbState("listening"); else if (!pendingQuestion) setOrbState("idle"); }).observe(mic, { attributes: true, attributeFilter: ["class"] });
  const answer = document.querySelector("#answer-text");
  if (answer) new MutationObserver(() => {
    if (answer.textContent.startsWith("正在结合")) setOrbState("thinking");
  }).observe(answer, { childList: true, characterData: true, subtree: true });
})();
