(function () {
  "use strict";

  const config = window.NuviaConfig;
  const engine = window.NuviaRuntime.engine;
  const escape = escapeHTML;
  let activeProductId = null;
  let ocrGeneration = 0;
  let imageToRead = null;
  let confirmedImage = null;

  function analyze(product) {
    return window.NuviaRuntime.analyze(product);
  }

  function pearGraphic(name = "nv-pear", className = "small-pear") {
    return `<svg class="${className}" viewBox="50 10 210 230" aria-hidden="true"><use href="#${name}"/></svg>`;
  }

  function nutritionValue(product, key, unit) {
    const value = product.input.nutrition?.[key];
    return typeof value === "number" && Number.isFinite(value)
      ? `${value} ${unit}`
      : "未提供";
  }

  function findingCard(finding) {
    return `<details class="finding-card level-${escape(finding.level)}"><summary><span>${escape(finding.name)}</span><span class="finding-level">${escape(finding.levelTxt)}</span>${icon("chevronRight")}</summary><p>${escape(finding.why)}</p><div class="finding-evidence">${(finding.steps || []).map((step) => `<div><strong>${escape(step.h)}</strong><p>${escape(step.c)}</p></div>`).join("")}</div></details>`;
  }

  function piecewisePct(val, stops) {
    if (val <= stops[0]) return 2;
    const max = stops[stops.length - 1];
    if (val >= max) return 98;
    const segCount = stops.length - 1;
    for (let i = 0; i < segCount; i++) {
      if (val <= stops[i + 1]) {
        const local = (val - stops[i]) / Math.max(0.0001, stops[i + 1] - stops[i]);
        return Math.round(((i + local) / segCount) * 100);
      }
    }
    return 98;
  }

  function metricRow({
    label,
    sublabel,
    value,
    description,
    iconName,
    missing = false,
    tone = "",
    ruler = null,
    defaultOpen = false,
  }) {
    const dotCls = missing ? "missing" : tone;
    const rulerHtml = ruler
      ? `<div class="detail-ruler" style="--ptr:${Math.max(2, Math.min(98, ruler.pct))}%">
          <div class="detail-ruler-pointer-row" aria-hidden="true"><span class="detail-ruler-pointer"></span></div>
          <div class="detail-ruler-segments ${ruler.kind}">
            ${ruler.segments.map((cls) => `<span class="seg ${cls}"></span>`).join("")}
          </div>
          <div class="detail-ruler-ticks">
            ${ruler.ticks.map((t) => `<span>${escape(t)}</span>`).join("")}
          </div>
        </div>`
      : "";
    return `<div class="detail-metric${defaultOpen ? " is-default-open" : ""}" data-metric-item>
      <button type="button" class="detail-metric-trigger" data-metric-toggle aria-expanded="false">
        <span class="detail-metric-icon">${icon(iconName)}</span>
        <span class="detail-metric-titles">
          <strong>${escape(label)}</strong>
          <small class="detail-metric-sub">${escape(sublabel)}</small>
        </span>
        <span class="detail-metric-value">${escape(value)}</span>
        <span class="detail-metric-dot ${dotCls}" aria-label="${missing ? "待补充" : "已有记录"}"></span>
        <span class="detail-metric-chev">${icon("chevronDown")}</span>
      </button>
      <div class="detail-metric-collapse">
        <div class="detail-metric-inner">
          <div class="detail-metric-panel">${rulerHtml}<p>${escape(description)}</p></div>
        </div>
      </div>
    </div>`;
  }

  function nutritionMetric(product, key, label, unit, iconName, basis, opts = {}) {
    const value = product.input.nutrition?.[key];
    const present = typeof value === "number" && Number.isFinite(value);
    let sublabel = "营养数值待补充";
    let ruler = null;
    let desc = "当前记录暂缺该项数值，可拍摄包装营养表核对补充。";

    if (present) {
      const ranges = {
        sugar: [0, 5, 15, 25],
        sodium: [0, 120, 600, 1200],
        protein: [0, 3, 6, 12],
        fiber: [0, 1.5, 3, 6],
      };
      const ticks = ranges[key];
      sublabel = `${basis} · 来源记录`;
      desc = `${basis}记录为 ${value} ${unit}。下方刻度仅标示数值位置，不代表健康评级；请与实物包装核对。`;
      if (ticks)
        ruler = {
          pct: piecewisePct(value, ticks),
          kind: "neutral",
          segments: ["seg-neutral", "seg-neutral", "seg-neutral"],
          ticks: ticks.map((tick, index) =>
            index === ticks.length - 1 ? `${tick}+` : String(tick),
          ),
        };
    }

    return metricRow({
      label,
      sublabel,
      value: present ? `${value} ${unit}` : "待补充",
      description: desc,
      iconName,
      missing: !present,
      ruler,
      defaultOpen: Boolean(opts.defaultOpen && present),
    });
  }

  const detailRunnerSvg = `<svg class="detail-runner-doodle" viewBox="0 0 84 62" fill="none" aria-hidden="true">
    <circle cx="38" cy="13" r="5.5" fill="#fff" stroke="#181a20" stroke-width="1.8"/>
    <path d="M40.2 12.2h.01" stroke="#181a20" stroke-width="2" stroke-linecap="round"/>
    <path d="M35 18.5c-4 3.5-8 8-12 10.5l-9-3.5-2.5 3.6 10.2 5.4c2.4 1 5.2-.3 7.8-2.6l5.5 6.8-13.5 9.8-3.8-2.5-2.6 3.5 6 4.4c1.6 1 3.4.5 5-.7l14.5-10.2 9.5 6.2 2.4 9.5 4.8-1.4-2.2-10.6c-.4-1.8-1.4-3-3-4l-7.2-4.6 5.2-7.8 9.2 3.2 1.8-4.4-10.6-4.4c-2.5-1-5.2-.6-7.6 1.2l-4.2 3.4" fill="#fff" stroke="#181a20" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M68 25c2.2-1.8 3.6-4.2 4-6.4M73 27c2-1.2 3.4-2.8 4.2-4.6" stroke="#181a20" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;

  function computeDataCompleteness(product, photo) {
    const nutrition = product.input.nutrition || {};
    const fields = [
      Boolean(photo),
      (product.input.ingredients || []).length > 0,
      Boolean(product.code),
      Boolean(product.sourceUrl),
      ...["sugar", "sodium", "protein", "fiber"].map(
        (key) => typeof nutrition[key] === "number" && Number.isFinite(nutrition[key]),
      ),
    ];
    const provided = fields.filter(Boolean).length;
    const score = Math.round((provided / fields.length) * 100);
    return { score, label: `资料完整度 · 已收录 ${provided}/${fields.length} 项`, tone: "is-data", pct: score };
  }

  function showProduct(id) {
    const product = productById(id);
    if (!product) return;
    activeProductId = id;
    window.NuviaRuntime.setProduct(product);
    history = [id, ...history.filter((value) => value !== id)].slice(0, 20);
    persist();
    renderProfile();
    if (sheetDialog.open) sheetDialog.close();
    const result = analyze(product);
    const relevant = result.findings || [];
    const summary = window.NuviaRuntime.profile().interests.length
      ? relevant.length
        ? `按照当前关注项，找到 ${relevant.length} 条相关提示。点击提示查看原文位置和依据。`
        : "当前规则没有命中所选关注项。尚未确认的信息仍需结合实物标签核对。"
      : "选择个人关注后，可以优先查看与你相关的成分。";
    const origin = product.edited
      ? "已由你核对修改"
      : product.sample
        ? "示例食品"
        : product.id.startsWith("custom-")
          ? "手动确认"
          : "库内记录";
    const basis =
      product.input.nutrition?.basis === "perServing" ? "每份" : "每 100 g";
    const photo = productPhoto(product);
    const productImage = photo || asset(product);
    const nutrition = product.input.nutrition || {};
    const scoreInfo = computeDataCompleteness(product, photo);
    const ingSublabel = !product.input.ingredients.length
      ? "配料表待补充"
      : relevant.length
        ? `命中 ${relevant.length} 项个人关注成分`
        : `已记录 ${product.input.ingredients.length} 项配料 · 未命中当前关注`;
    const ingTone = relevant.some((f) => f.level === "high")
      ? "warn-high"
      : relevant.length
        ? "warn-mid"
        : "";
    const rawMetricItems = [
      {
        missing: !product.input.ingredients.length,
        html: metricRow({
          label: "配料",
          sublabel: ingSublabel,
          value: `${product.input.ingredients.length} 种`,
          description: product.ingredients || "当前记录未提供配料表。",
          iconName: "leafVein",
          missing: !product.input.ingredients.length,
          tone: ingTone,
        }),
      },
      {
        missing: !(
          typeof nutrition.protein === "number" &&
          Number.isFinite(nutrition.protein)
        ),
        html: nutritionMetric(product, "protein", "蛋白质", "g", "dumbbell", basis),
      },
      {
        missing: !(
          typeof nutrition.fiber === "number" &&
          Number.isFinite(nutrition.fiber)
        ),
        html: nutritionMetric(product, "fiber", "膳食纤维", "g", "wheat", basis),
      },
      {
        missing: !(
          typeof nutrition.sugar === "number" &&
          Number.isFinite(nutrition.sugar)
        ),
        html: nutritionMetric(product, "sugar", "糖", "g", "sugarCubes", basis, {
          defaultOpen: true,
        }),
      },
      {
        missing: !(
          typeof nutrition.sodium === "number" &&
          Number.isFinite(nutrition.sodium)
        ),
        html: nutritionMetric(product, "sodium", "钠", "mg", "saltShaker", basis),
      },
    ];
    const metrics = rawMetricItems
      .sort((a, b) => Number(a.missing) - Number(b.missing))
      .map((item) => item.html)
      .join("");
    document.querySelector("#detail-content").innerHTML = `
      <header class="detail-top">
        <button class="round-button" data-close-detail aria-label="返回">${icon("chevronLeft")}</button>
        <span class="detail-brand"><img src="assets/nuvia-blue.svg" alt="">Nuvia</span>
        <button class="round-button ${favorites.includes(id) ? "is-saved" : ""}" data-favorite="${escape(id)}" aria-label="${favorites.includes(id) ? "取消收藏" : "收藏"}${escape(product.name)}" aria-pressed="${favorites.includes(id)}">${icon("bookmark")}</button>
      </header>
      <div class="detail-product-area ${photo ? "has-photo" : "no-photo"}"><img class="detail-product-image" src="${escape(productImage)}" alt="${escape(photo ? `${product.name}包装图` : "商品类型插画，暂无包装照")}" data-photo-fallback="${asset(product)}">${detailRunnerSvg}</div>
      <div class="detail-product-heading"><h1>${escape(product.name)}</h1><p>${escape(product.brand || product.kind)} · ${escape(product.size || "规格未提供")}</p><small>${escape(origin)} · ${product.verified ? "资料已核对" : "包装待核对"} · 以实物标签为准</small></div>
      <nav class="detail-tabs" aria-label="商品详情内容"><button type="button" class="is-active" data-detail-tab="score" aria-selected="true">商品指标</button><button type="button" data-detail-tab="ai" aria-selected="false">问 AI</button><button type="button" data-detail-tab="family" aria-selected="false">家庭提示</button></nav>
      <section class="detail-view" data-detail-view="score" aria-label="商品指标">
      <button class="detail-score" data-scroll-metrics aria-label="查看资料完整度与逐项指标"><span class="detail-score-dot ${scoreInfo.tone}"></span><strong>${scoreInfo.score}<small>/100</small></strong><span class="detail-score-copy"><b>${escape(scoreInfo.label)}</b><small>仅表示资料齐全程度，非健康评分</small><span class="detail-score-track"><i style="--target-w:${scoreInfo.pct}%"></i></span></span></button>
      <div class="detail-body">
        <div class="detail-metrics-heading" id="detail-metrics"><h2>看懂这款食品</h2><span>${product.input.nutrition ? basis : "营养数据待补充"}</span></div>
        <div class="detail-metrics">${metrics}</div>
        <div class="detail-notice">${pearGraphic()}<div><strong>我的关注</strong><p>${escape(summary)}</p></div></div>
        ${relevant.length ? `<h2>与你相关的提示</h2><div class="findings-list">${relevant.map(findingCard).join("")}</div>` : ""}
        <div class="detail-section-heading"><h2>配料表</h2><span>${product.input.ingredients.length} 项</span></div>
        <p class="ingredients">${escape(product.ingredients)}</p>
        <div class="ingredient-tags">${result.ingredients.map((item) => `<button data-ingredient="${escape(item.raw)}">${escape(item.raw)}${item.unknown ? " · 待确认" : ""}</button>`).join("")}</div>
        ${result.uncertainties.length ? `<details class="uncertainty-list"><summary>还有 ${result.uncertainties.length} 项信息需要确认 ${icon("chevronRight")}</summary>${result.uncertainties.map((item) => `<div><strong>${escape(item.name)}</strong><p>${escape(item.detail)}</p><p class="uncertainty-remedy">${escape(item.remedy)}</p></div>`).join("")}</details>` : ""}
        <p class="detail-disclaimer">资料来源为${escape(product.source)}。${product.sourceUrl && /^https:\/\/world\.openfoodfacts\.org\/product\/\d+$/.test(product.sourceUrl) ? `<a href="${escape(product.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看来源记录 ↗</a>` : ""}规则分析不能替代对当前包装与批次的核对。</p>
        <div class="detail-actions"><button class="sheet-button sheet-secondary" data-compare="${escape(id)}">${icon("grid")}对比食品</button><button class="primary-button" data-detail-tab="ai">${icon("sparkles")}问 AI</button></div>
      </div>
      </section>
      <section class="detail-view detail-ai-view" data-detail-view="ai" aria-label="针对这款食品问 AI" hidden><div class="detail-view-heading"><span class="detail-ai-orb" aria-hidden="true"></span><span class="detail-view-kicker">Nuvia AI</span><h2>关于这款食品，你想了解什么？</h2><p>围绕 ${escape(product.name)} 的配料、营养和你的关注继续聊。</p></div><div class="detail-ai-status" role="status"></div><div class="detail-ai-turns" role="log" aria-live="polite"></div><div class="detail-ai-suggestions"><button type="button" data-detail-suggest="这款食品有哪些需要留意的配料？">留意的配料</button><button type="button" data-detail-suggest="营养表里最值得关注的是什么？">看营养表</button><button type="button" data-detail-suggest="它适合我的关注项吗？">结合我的关注</button></div><form class="detail-ai-form"><label class="sr-only" for="detail-ai-question">询问这款食品</label><input id="detail-ai-question" name="question" maxlength="120" placeholder="问问这款食品…" autocomplete="off" required><button type="submit" aria-label="发送问题">${icon("arrowUpRight")}</button></form><p class="detail-ai-footnote">回答依据当前商品资料与个人档案。请核对包装实物。</p></section>
      <section class="detail-view detail-family-view" data-detail-view="family" aria-label="家庭成员提示" hidden></section>
      <nav class="detail-bottom-nav" aria-label="详情页导航"><button data-detail-page="home">${icon("home")}<span>首页</span></button><button data-detail-page="ai">${icon("sparkles")}<span>AI</span></button><button data-detail-page="profile">${icon("user")}<span>我的</span></button></nav>`;
    detailDialog.scrollTop = 0;
    if (!detailDialog.open) detailDialog.showModal();
    requestAnimationFrame(() => {
      const scoreFill = detailDialog.querySelector(".detail-score-track i");
      if (scoreFill) scoreFill.classList.add("is-ready");
      setTimeout(() => {
        const firstOpen = detailDialog.querySelector(".detail-metric.is-default-open");
        if (firstOpen) {
          firstOpen.classList.add("is-open");
          firstOpen
            .querySelector("[data-metric-toggle]")
            ?.setAttribute("aria-expanded", "true");
        }
      }, 150);
    });
    window.NuviaFeatures?.enhanceDetail(product, result);
    window.dispatchEvent(new CustomEvent("nuvia:detail-open", { detail: { id: product.id } }));
  }

  function analyzeManual(content) {
    const text = content.replace(/^(?:配料表?|原料表?|成分)\s*[:：]\s*/, "");
    const ingredients = window.SACOCR.splitTopLevel(text)
      .map((item) => item.trim())
      .filter(Boolean);
    if (!ingredients.length) {
      toast("请检查配料内容，至少需要一项完整配料");
      return;
    }
    if (
      ingredients.length > 120 ||
      ingredients.some((item) => item.length > 200)
    ) {
      toast("配料内容较长，请检查分隔符与括号是否完整");
      return;
    }
    const nameInput = document.querySelector("#manual-name");
    const name = nameInput?.value.trim().slice(0, 40) ||
      (pendingBarcode ? "食品 " + pendingBarcode : "手动录入的食品");
    const fromImage =
      document.querySelector("#manual-form")?.dataset.ocr === "true" &&
      confirmedImage;
    const imageInput = fromImage
      ? {
          confidence: Math.min(
            fromImage.quality?.confidence ?? 1,
            fromImage.confidence > 0 ? fromImage.confidence / 100 : 1,
          ),
          quality: fromImage.quality?.quality || {
            blur: false,
            glare: false,
            smallText: false,
          },
        }
      : {
          confidence: 1,
          quality: { blur: false, glare: false, smallText: false },
        };
    const record = {
      id: `custom-${crypto.randomUUID()}`,
      code: pendingBarcode || undefined,
      name,
      kind: fromImage ? "图片识别" : "手动录入",
      category: "pantry",
      size: "规格未提供",
      art: "biscuit",
      color: "nut",
      ingredients: ingredients.join("、"),
      source: fromImage
        ? fromImage.origin + " · 用户核对"
        : "用户确认的配料文字",
      verified: false,
      input: {
        product: { name, origin: "手动确认" },
        ingredients,
        image: imageInput,
        nutrition: null,
        hasAllergenAdvisory: /可能含|同线生产|致敏原/.test(content),
      },
    };
    products.push(record);
    pendingBarcode = "";
    window.NuviaRuntime.setProduct(record);
    persist();
    renderProducts();
    showProduct(record.id);
  }

  function answer(question) {
    return window.NuviaRuntime.answer(question);
  }

  function previewImage(url, title) {
    imageToRead = url;
    confirmedImage = null;
    openSheet(
      title,
      `<img class="sheet-result-image" id="submitted-image" alt="待识别的配料表图片"><p class="sheet-copy">识别后先核对文字，再分析配料。</p><button class="primary-button sheet-button" id="run-local-ocr">${icon("scan")}识别配料表</button><p class="sheet-preview-notice" id="ocr-progress" role="status"></p>`,
    );
    document.querySelector("#submitted-image").src = url;
  }

  async function recognizeImage() {
    if (!imageToRead) return;
    const generation = ++ocrGeneration;
    const button = document.querySelector("#run-local-ocr");
    const status = document.querySelector("#ocr-progress");
    button.disabled = true;
    status.textContent = "正在加载本地识别引擎…";
    try {
      const result = await window.NuviaRuntime.recognizeLabel(
        imageToRead,
        (message) => {
          if (generation === ocrGeneration && status.isConnected)
            status.textContent = message;
        },
      );
      if (generation !== ocrGeneration || !sheetDialog.open) return;
      if (!result.ok) {
        status.textContent =
          "暂时没有读到完整配料文字，请换一张更清晰的图片，或使用手动输入。";
        button.disabled = false;
        return;
      }
      confirmedImage = result;
      openSheet(
        "确认识别内容",
        `<p class="sheet-copy">请对照包装核对，尤其留意括号、配料名称和数量。确认后再生成分析。</p>${result.quality?.reasons?.length ? `<p class="form-error">${escape(result.quality.reasons.join("。"))}，建议重拍。质量不足时会保留无法确认提示。</p>` : ""}<form id="manual-form" data-ocr="true"><label class="field-label" for="manual-name">食品名称</label><input class="single-input" id="manual-name" maxlength="40" value="${escape(foodCatalog.nameFor(pendingBarcode) || result.productName || "拍照识别的食品")}"><label class="field-label" for="manual-input">配料文字</label><textarea class="sheet-input" id="manual-input" aria-label="配料表内容" required maxlength="3000">${escape(result.ingredients.join("、"))}</textarea><button class="primary-button sheet-button" type="submit">确认并分析 ${icon("arrowUpRight")}</button></form><details class="ocr-original"><summary>查看识别原文</summary><p>${escape(result.rawText)}</p><p>${escape(result.origin || "本地 OCR")}${result.quality ? " · 图片质量已检查" : ""}</p></details>`,
      );
    } catch {
      if (generation !== ocrGeneration || !status.isConnected) return;
      status.textContent = "本地识别暂时不可用，可以重新尝试或手动输入配料。";
      button.disabled = false;
    }
  }

  let pendingBarcode = "";
  function searchBarcodeNames(query, page = 0) {
    if (foodCatalog.key(query)) return barcodeLookup(query);
    const term = query.toLowerCase().replace(/\s/g, "");
    const matches = [];
    for (const code in window.NuviaBarcodeNames) {
      const name = window.NuviaBarcodeNames[code];
      if (name.toLowerCase().replace(/\s/g, "").includes(term) || code.includes(term))
        matches.push(code);
    }
    const start = 20 * page;
    const rows = matches.slice(start, start + 20).map(code =>
      `<button class="cn-match" data-barcode-choice="${code}"><span>${escape(foodCatalog.nameFor(code))}<small>${code}</small></span>${icon("chevronRight")}</button>`).join("");
    openSheet("更多中文商品", `<p class="sheet-copy">${matches.length ? `找到 ${matches.length} 条名称记录，请对照条形码确认包装。` : "没有匹配的名称，可以拍摄包装配料表。"}</p>
      ${rows || '<button id="scan-button" class="primary-button sheet-button">拍配料表</button>'}
      ${matches.length > 20 ? `<div class="catalog-pagination"><button data-name-page="${page-1}" ${!page ? "disabled":""}>上一页</button><span>${page+1} / ${Math.ceil(matches.length/20)}</span><button data-name-page="${page+1}" ${start+20 >= matches.length ? "disabled":""}>下一页</button></div>` : ""}`);
    sheetDialog.scrollTop = 0;
  }

  function barcodeLookup(raw) {
    const code = window.SACBarcode.normalizeCode(raw);
    if (!foodCatalog.key(code)) {
      const error = document.querySelector("#barcode-error");
      if (error) error.textContent = "条码校验未通过，请对准包装上的商品条形码或核对数字。";
      return;
    }
    window.SACBarcode.stop();
    const item = foodCatalog.find(code);
    if (item) return showProduct(item.id);
    const name = foodCatalog.nameFor(code);
    openSheet(name ? "请核对商品" : "已识别条形码", `
      <div class="barcode-summary"><strong>${escape(name || "暂未收录这款食品")}</strong><small>${code}</small></div>
      <p class="sheet-copy">${name ? "这款商品还缺配料表。确认包装一致后，拍照或输入配料即可分析。" : "可以拍下包装上的配料表，确认后下次扫码就能直接查看。"}</p>
      <button class="primary-button sheet-button" data-label-code="${code}">${icon("camera")}拍摄或上传配料表</button>
      <button class="sheet-button sheet-secondary" data-online-barcode="${code}">联网查配料</button>
      <p id="barcode-error" class="form-error" role="status"></p>
      <div class="barcode-tools"><button class="text-button" data-manual-code="${code}">手动输入配料</button><button class="text-button" id="scan-barcode-instead">重新扫码</button></div>`);
    sheetDialog.scrollTop = 0;
  }

  function openBarcode() {
    stopMedia();
    pendingBarcode = "";
    openSheet("扫条形码", `
      <p class="sheet-copy">对准食品包装上的条形码，也可以上传照片或输入编号。</p>
      <div id="barcode-reader" class="barcode-reader" hidden></div>
      <button class="primary-button sheet-button" id="start-barcode">${icon("scan")}打开相机扫码</button>
      <button class="sheet-button sheet-secondary" id="choose-barcode-photo">从相册选择条码</button>
      <input id="barcode-photo" type="file" accept="image/*" hidden>
      <form id="barcode-form">
        <label class="field-label" for="barcode-value">条码编号</label>
        <input class="single-input" id="barcode-value" inputmode="numeric" pattern="[0-9]{8}|[0-9]{12,14}" maxlength="14" placeholder="输入 8、12、13 或 14 位数字" required>
        <p id="barcode-error" class="form-error" role="status"></p>
        <button class="sheet-button sheet-secondary" type="submit">查询商品</button>
      </form>`);
    sheetDialog.scrollTop = 0;
  }

  async function startBarcode() {
    const button = document.querySelector("#start-barcode");
    const reader = document.querySelector("#barcode-reader");
    button.disabled = true;
    document.querySelector("#barcode-error").textContent = "";
    reader.hidden = false;
    try {
      await window.SACBarcode.start("barcode-reader", (code) =>
        barcodeLookup(code),
      );
      if (button.isConnected) {
        button.textContent = "扫描中，请对准条形码";
      }
    } catch {
      window.SACBarcode.stop();
      if (!button.isConnected) return;
      reader.hidden = true;
      button.disabled = false;
      const error = document.querySelector("#barcode-error");
      if (error) error.textContent = "无法打开摄像头，可以直接输入条码编号。";
    }
  }

  function openCompare(id) {
    if (detailDialog.open) detailDialog.close();
    const first =
      productById(id) || productById(activeProductId) || products[0];
    const options = products
      .map(
        (item) =>
          `<option value="${escape(item.id)}">${escape(item.name)}</option>`,
      )
      .join("");
    openSheet(
      "食品对比",
      `<p class="sheet-copy">选择两款食品，查看配料与营养记录。</p><form id="compare-form"><label class="field-label" for="compare-a">第一款食品</label><select class="single-input" id="compare-a">${options}</select><label class="field-label" for="compare-b">第二款食品</label><select class="single-input" id="compare-b">${options}</select><button class="primary-button sheet-button" type="submit">开始对比 ${icon("arrowUpRight")}</button></form>`,
    );
    document.querySelector("#compare-a").value = first.id;
    document.querySelector("#compare-b").value = (
      products.find(
        (item) => item.id !== first.id && item.category === first.category,
      ) || products.find((item) => item.id !== first.id)
    ).id;
  }

  function compareSelected() {
    const first = productById(document.querySelector("#compare-a").value);
    const second = productById(document.querySelector("#compare-b").value);
    if (!first || !second || first.id === second.id) {
      toast("请选择两款不同的食品");
      return;
    }
    const basis = (item) =>
      item.input.nutrition?.basis === "perServing" ? "每份" : "每 100 g";
    const row = (label, key, unit) =>
      `<div class="comparison-row"><span>${label}</span><strong>${nutritionValue(first, key, unit)}</strong><strong>${nutritionValue(second, key, unit)}</strong></div>`;
    openSheet(
      "食品对比",
      `<div class="compare-products"><div><img src="${asset(first)}" alt=""><strong>${escape(first.name)}</strong></div><span>VS</span><div><img src="${asset(second)}" alt=""><strong>${escape(second.name)}</strong></div></div><div class="comparison-row comparison-head"><span>计量基准</span><strong>${basis(first)}</strong><strong>${basis(second)}</strong></div>${row("糖", "sugar", "g")}${row("钠", "sodium", "mg")}${row("蛋白质", "protein", "g")}${row("能量", "energy", "kJ")}<div class="comparison-row"><span>配料数量</span><strong>${first.input.ingredients.length} 项</strong><strong>${second.input.ingredients.length} 项</strong></div><div class="compare-ingredients"><h3>${escape(first.name)}</h3><p>${escape(first.ingredients)}</p><h3>${escape(second.name)}</h3><p>${escape(second.ingredients)}</p></div><p class="sheet-preview-notice">按各自原始计量基准展示。基准不同的数值不能直接比较。库内商品记录需与当前包装核对。</p><button class="sheet-button sheet-secondary" id="compare-products">换两款看看</button>`,
    );
  }

  function ingredientCard(item) {
    return `<details class="knowledge-card"><summary>${escape(item.name)}${icon("chevronRight")}</summary><p>${escape(item.desc || "资料待补充")}</p><p class="knowledge-source">资料来源：${escape(item.source || "未提供")}</p></details>`;
  }

  function openKnowledge(name = "") {
    if (detailDialog.open) detailDialog.close();
    openSheet(
      "认识配料",
      `<p class="sheet-copy">搜索配料名称，了解它在食品中的用途和相关信息。</p><input class="single-input" id="knowledge-search" type="search" aria-label="搜索配料" placeholder="搜索配料名称或别名"><div id="knowledge-results"></div>`,
    );
    document.querySelector("#knowledge-search").value = name;
    renderKnowledge(name);
  }

  function renderKnowledge(query) {
    const word = query.trim().toLowerCase();
    const results = config.kb.filter((item) =>
      [item.name, ...(item.aliases || [])]
        .join(" ")
        .toLowerCase()
        .includes(word),
    );
    document.querySelector("#knowledge-results").innerHTML = results.length
      ? `${results.slice(0, 30).map(ingredientCard).join("")}${results.length > 30 ? '<p class="sheet-preview-notice">显示前 30 项，输入名称可以继续检索。</p>' : ""}`
      : '<p class="sheet-empty">暂时没有找到，请核对完整配料名称。</p>';
  }

  function openSources() {
    const citations = window.SACCite.createCitationIndex(config);
    const citationNote = (code) => {
      if (citations.current.some((item) => item.code === code))
        return "当前规则或知识条目引用";
      if (citations.pending.some((item) => item.code === code))
        return "原资料登记的待实施条目";
      if (citations.superseded.some((item) => item.code === code))
        return "原资料登记的已被替代条目";
      return "已收录，当前规则未引用";
    };
    openSheet(
      "数据与依据",
      `<p class="sheet-copy">沿用原项目商品资料、配料知识库和规则文件。商品记录中保留来源与核验状态，未提供的数值保持为空。</p><div class="source-counts"><div><strong>${products.length}</strong><span>食品记录</span></div><div><strong>${config.kb.length}</strong><span>配料条目</span></div><div><strong>${config.rules.length}</strong><span>分析规则</span></div></div><h3 class="library-heading">原项目登记的标准</h3>${config.std.map((item) => `<details class="knowledge-card"><summary>${escape(item.code)}${icon("chevronRight")}</summary><p>${escape(item.name)}</p><p class="knowledge-source">${escape(citationNote(item.code))}</p><p class="knowledge-source">原项目登记状态 ${escape(item.status)}<br>原项目复核日期 ${escape(item.verifiedAt || "未提供")}</p>${item.transitionNote ? `<p>${escape(item.transitionNote)}</p>` : ""}</details>`).join("")}<p class="sheet-preview-notice">本次整合沿用上述资料，未重新复核其中的标准与知识条目。Open Food Facts 记录沿用原有来源与 ODbL 1.0 许可。</p>`,
    );
  }

  document.querySelector("#preferences").innerHTML = config.interests
    .map(
      (item) =>
        `<button data-pref="${escape(item.name)}" aria-pressed="false"><span>${icon(item.group === "乳制品" ? "milk" : item.group === "代谢" ? "sliders" : "leaf")}</span>${escape(item.name)}<span class="pref-check">${icon("check")}</span></button>`,
    )
    .join("");
  window.SACBarcode.configure(Object.fromEntries(products.filter(p => foodCatalog.key(p.code)).map(p => [p.code, p])));
  renderProfile();

  document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.barcodeChoice) return barcodeLookup(button.dataset.barcodeChoice);
    if (button.hasAttribute("data-name-page")) return searchBarcodeNames(searchInput.value.trim(),Number(button.dataset.namePage));
    if (button.dataset.labelCode || button.dataset.manualCode) {
      pendingBarcode = button.dataset.labelCode || button.dataset.manualCode;
      if (button.dataset.labelCode) openScan();
      else openManual();
      sheetDialog.scrollTop = 0;
    }
    if (pendingBarcode && (button.dataset.manualCode || button.id === "manual-entry")) {
      document.querySelector("#manual-name").value = foodCatalog.nameFor(pendingBarcode).slice(0,40);
    }
    const actions = {
      "lookup-barcode": openBarcode,
      "scan-barcode-instead": () => { openBarcode(); startBarcode(); },
      "choose-barcode-photo": () => document.querySelector("#barcode-photo").click(),
      "manual-shortcut": openManual,
      "start-barcode": startBarcode,
      "run-local-ocr": recognizeImage,
      "compare-products": () => openCompare(),
      "ingredient-library": () => openKnowledge(),
      "source-library": openSources,
    };
    if (actions[button.id]) actions[button.id]();
    if (button.dataset.compare) openCompare(button.dataset.compare);
    if (button.dataset.ingredient) openKnowledge(button.dataset.ingredient);
    if (button.dataset.pref) window.NuviaRuntime.notifyChanged();
    if (button.id === "nv-access" && window.accountPrefix)
      sessionStorage.removeItem("nuvia.preview.email");
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "knowledge-search")
      renderKnowledge(event.target.value);
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id === "barcode-form") {
      event.preventDefault();
      barcodeLookup(document.querySelector("#barcode-value").value);
    }
    if (event.target.id === "compare-form") {
      event.preventDefault();
      compareSelected();
    }
  });

  sheetDialog.addEventListener("close", () => {
    pendingBarcode = "";
    ocrGeneration++;
    window.SACBarcode.stop();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) window.SACBarcode.stop();
  });
  window.addEventListener("pagehide", () => {
    window.SACBarcode.stop();
    window.SACOCR.terminate();
  });

  window.NuviaIntegration = {
    showProduct,
    barcodeLookup,
    searchBarcodeNames,
    analyzeManual,
    answer,
    previewImage,
    getActiveProduct: () => productById(activeProductId),
    analyze,
    openKnowledge,
    openCompare,
  };
})();
