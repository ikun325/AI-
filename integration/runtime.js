(function () {
  "use strict";

  const apiBase = (document.documentElement.dataset.apiBase || "").replace(/\/+$/, "");
  const apiUrl = (path) => apiBase + path;
  const cfg = window.NuviaConfig;
  const engine = window.SAEngine.createEngine(cfg);
  const tools = window.SACTools.createTools({ engine, cfg });
  const storage = {
    getItem(key) {
      try {
        return localStorage.getItem((window.accountPrefix || "") + key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        localStorage.setItem((window.accountPrefix || "") + key, value);
      } catch {
        toast("本地空间不足或无法保存，请先导出档案");
      }
    },
    removeItem(key) {
      try {
        localStorage.removeItem((window.accountPrefix || "") + key);
      } catch {}
    },
  };
  const session = window.SACSession.createSession({ storage });
  const orchestrator = window.SACOrchestrator.createOrchestrator({
    engine,
    cfg,
    tools,
    session,
    agent: window.SACAgent,
    gap: window.SACGap,
  });
  const stateKey = "nuvia.workspace.v1";
  let savedState = {};
  try {
    savedState = JSON.parse(storage.getItem(stateKey) || "{}");
  } catch {}
  const validInterest = (value) =>
    typeof value === "string" &&
    (cfg.interests.some((item) => item.name === value) ||
      !engine.validateCustomInterest(value).error);
  const cleanInterests = (values) =>
    Array.isArray(values)
      ? [...new Set(values.filter(validInterest))].slice(0, 30)
      : [];
  const defaults = {
    id: "self",
    name: "我",
    avatar: "",
    interests: cleanInterests(preferences),
  };
  const members = [defaults];
  if (Array.isArray(savedState.members)) {
    for (const member of savedState.members.slice(0, 20)) {
      if (
        !member ||
        typeof member.id !== "string" ||
        !/^(self|member-[a-f0-9-]+)$/.test(member.id)
      )
        continue;
      const item = {
        id: member.id,
        name: String(member.name || "家庭成员").slice(0, 16),
        interests: cleanInterests(member.interests),
        avatar:
          typeof member.avatar === "string" &&
          /^data:image\/(?:png|jpeg);base64,/.test(member.avatar) &&
          member.avatar.length < 200000
            ? member.avatar
            : "",
      };
      if (item.id === "self") members[0] = item;
      else if (!members.some((existing) => existing.id === item.id))
        members.push(item);
    }
  }
  const healthOptions = [
    { name: "心血管疾病", group: "general" },
    { name: "糖尿病/高血糖", group: "general" },
    { name: "高血压", group: "general" },
    { name: "高血脂", group: "general" },
    { name: "脂肪肝", group: "general" },
    { name: "肥胖", group: "general" },
    { name: "便秘", group: "general" },
    { name: "肾脏疾病", group: "general" },
    { name: "偏头痛", group: "general" },
    { name: "乳糖不耐受", group: "general", rule: "乳糖不耐受" },
    { name: "痛风/尿酸高", group: "general" },
    { name: "慢性胃病", group: "general" },
    { name: "肠道敏感", group: "general" },
    { name: "孕期", group: "population", rule: "孕期" },
    { name: "哺乳期", group: "population" },
  ];
  const healthNames = new Set(healthOptions.map((item) => item.name));
  const cleanHealth = (values) => Array.isArray(values)
    ? [...new Set(values.filter((value) => healthNames.has(value)))].slice(0, 3)
    : [];
  const healthSelections = {};
  for (const member of members)
    healthSelections[member.id] = cleanHealth(savedState.healthSelections?.[member.id]);
  const state = {
    members,
    healthSelections,
    activeMember: members.some(
      (member) => member.id === savedState.activeMember,
    )
      ? savedState.activeMember
      : "self",
    overrides:
      savedState.overrides &&
      typeof savedState.overrides === "object" &&
      !Array.isArray(savedState.overrides)
        ? savedState.overrides
        : {},
    intakes:
      savedState.intakes && typeof savedState.intakes === "object"
        ? savedState.intakes
        : {},
    turns: Array.isArray(savedState.turns)
      ? savedState.turns
          .filter(
            (turn) =>
              turn &&
              typeof turn.question === "string" &&
              typeof turn.answer === "string",
          )
          .slice(-40)
          .map((turn) => ({
            ...turn,
            question: turn.question.slice(0, 120),
            answer: turn.answer.slice(0, 600),
            evidence: Array.isArray(turn.evidence)
              ? turn.evidence
                  .filter((item) => typeof item === "string")
                  .slice(0, 3)
                  .map((item) => item.slice(0, 600))
              : [],
          }))
      : [],
    currentId:
      typeof savedState.currentId === "string" ? savedState.currentId : "",
    basket: Array.isArray(savedState.basket)
      ? savedState.basket
          .filter((id) => products.some((product) => product.id === id))
          .slice(0, 12)
      : [],
    tts: savedState.tts === true,
    cloudPreferred: savedState.cloudPreferred !== false,
  };
  let cloudEnabled = false;
  let service = {
    enabled: false,
    service: "",
    preset: "dashscope",
    presetLabel: "",
    model: "",
    realtimeReady: false,
    realtimeModel: "",
    voice: "Cherry",
  };
  let busy = false;
  let questionController = null;
  let activeRequestController = null;
  let awaitingGap = null;
  let contextEpoch = 0;
  const analysisCache = new Map();

  function dispatch(type, detail) {
    window.dispatchEvent(new CustomEvent(type, { detail }));
  }
  function currentMember() {
    return (
      state.members.find((member) => member.id === state.activeMember) ||
      state.members[0]
    );
  }
  function profileFor(member = currentMember()) {
    const manualInterests =
      member.id === state.activeMember
        ? cleanInterests(preferences)
        : cleanInterests(member.interests);
    const healthRules = (state.healthSelections[member.id] || [])
      .map((name) => healthOptions.find((item) => item.name === name)?.rule)
      .filter(Boolean);
    const interests = cleanInterests([...manualInterests, ...healthRules]);
    return {
      interests,
      clarify: {
        lactose: interests.includes("牛奶蛋白过敏")
          ? "allergy"
          : interests.includes("乳糖不耐受")
            ? "intolerance"
            : undefined,
      },
    };
  }
  function save() {
    currentMember().interests = cleanInterests(preferences);
    storage.setItem(stateKey, JSON.stringify(state));
    session.setProfile(profileFor());
  }
  function invalidate() {
    contextEpoch++;
    analysisCache.clear();
    if (activeRequestController) activeRequestController.abort();
    dispatch("nuvia:workspace", state);
  }
  function notifyChanged() {
    save();
    persist();
    renderProfile();
    invalidate();
  }

  function migrateLegacyProfile() {
    if (Object.keys(savedState).length) return;
    const old = session.get().profile || {};
    if (!old.interests?.length) return;
    state.members[0].interests = cleanInterests(old.interests);
    for (const member of Array.isArray(old.familyCustom)
      ? old.familyCustom
      : []) {
      const name = String(member.name || "")
        .trim()
        .slice(0, 16);
      if (name)
        state.members.push({
          id: "member-" + crypto.randomUUID(),
          name,
          avatar: "",
          interests: cleanInterests(old.familyProfiles?.[member.id]),
        });
    }
  }
  migrateLegacyProfile();
  preferences = currentMember().interests.slice();

  function present(product) {
    if (!product) return null;
    const override = state.overrides[product.id];
    if (!override || typeof override !== "object") return product;
    const result = {
      ...product,
      input: structuredClone(product.input),
      edited: true,
    };
    if (typeof override.name === "string" && override.name.trim())
      result.name = override.name.slice(0, 40);
    if (typeof override.size === "string")
      result.size = override.size.slice(0, 40);
    if (
      Array.isArray(override.ingredients) &&
      override.ingredients.length &&
      override.ingredients.length <= 120 &&
      override.ingredients.every(
        (value) =>
          typeof value === "string" && value.trim() && value.length <= 200,
      )
    )
      result.input.ingredients = override.ingredients.slice();
    if (Object.prototype.hasOwnProperty.call(override, "nutrition")) {
      const values = {};
      for (const [key, , , max] of window.SACNutrition.fields) {
        const value = override.nutrition?.[key];
        if (
          typeof value === "number" &&
          Number.isFinite(value) &&
          value >= 0 &&
          value <= max
        )
          values[key] = value;
      }
      result.input.nutrition = Object.keys(values).length
        ? {
            ...values,
            basis:
              override.nutrition.basis === "perServing"
                ? "perServing"
                : "per100g",
          }
        : null;
    }
    if (typeof override.hasAllergenAdvisory === "boolean")
      result.input.hasAllergenAdvisory = override.hasAllergenAdvisory;
    if (Array.isArray(override.foldedIngredients))
      result.input.foldedIngredients = override.foldedIngredients
        .filter((value) => typeof value === "string")
        .slice(0, 20);
    if (Array.isArray(override.kbMissing))
      result.input.kbMissing = override.kbMissing
        .filter((value) => typeof value === "string")
        .slice(0, 120);
    if (override.image && typeof override.image.confidence === "number") {
      result.input.image = {
        confidence: Math.max(0, Math.min(1, override.image.confidence)),
        quality: {
          blur: override.image.quality?.blur === true,
          glare: override.image.quality?.glare === true,
          smallText: override.image.quality?.smallText === true,
        },
      };
    }
    result.input.product = {
      ...result.input.product,
      name: result.name,
      size: result.size,
    };
    result.ingredients = result.input.ingredients.join("、");
    return result;
  }

  function getProduct(id = state.currentId) {
    return present(products.find((product) => product.id === id));
  }
  function setProduct(product) {
    if (!product) return;
    if (state.currentId !== product.id) {
      stopAnswer();
      state.currentId = product.id;
      awaitingGap = null;
      session.clearProduct();
      invalidate();
    }
    contextProduct = getProduct(product.id);
    session.setProduct({
      id: product.id,
      name: product.name,
      size: product.size,
    });
    save();
    dispatch("nuvia:context", getProduct());
  }
  function inputFor(product, member) {
    const input = structuredClone(present(product).input);
    input.profile = profileFor(member);
    const intake = state.intakes[product.id];
    if (
      intake &&
      ["grams", "package"].includes(intake.mode) &&
      typeof intake.value === "number" &&
      Number.isFinite(intake.value) &&
      intake.value > 0
    )
      input.profile.intake = { mode: intake.mode, value: intake.value };
    return input;
  }
  function analyze(product, member) {
    const input = inputFor(product, member);
    const signature = JSON.stringify(input);
    if (analysisCache.has(signature)) return analysisCache.get(signature);
    const call = tools.call("analyze_product", { input });
    const result = call.ok ? call.data : engine.analyze(input);
    if (analysisCache.size > 128) analysisCache.clear();
    analysisCache.set(signature, result);
    orchestrator.syncCalls();
    return result;
  }

  async function request(route, body, signal) {
    const controller = new AbortController();
    activeRequestController = controller;
    const onAbort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), 26000);
    try {
      const response = await fetch(apiUrl("/api/" + route), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
        redirect: "error",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true) {
        if (response.status === 401 && service.managed) void refreshService();
        const error = new Error(
          data.message ||
            (response.status === 422
              ? "当前资料未能可靠识别，请补充清晰信息"
              : "服务暂不可用"),
        );
        error.status = response.status;
        throw error;
      }
      return data;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (activeRequestController === controller)
        activeRequestController = null;
    }
  }

  async function prepareImage(url) {
    const image = await window.SACImage.loadImage(url);
    const scale = Math.min(
      1,
      2048 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  }
  async function quality(url) {
    const image = await window.SACImage.loadImage(url);
    const pixels = window.SACImage.pixelsFromImage(image, 480);
    return window.SACImage.analyzePixels(
      pixels.data,
      pixels.width,
      pixels.height,
      { minSide: Math.min(pixels.srcW, pixels.srcH) },
    );
  }
  async function recognizeLabel(url, onProgress) {
    const imageQuality = await quality(url).catch(() => null);
    if (isCloudEnabled()) {
      onProgress?.("正在使用已配置的图像识别 API…");
      try {
        const result = await request("vision", {
          image: await prepareImage(url),
        });
        return {
          ...result,
          rawText: result.text,
          productName: "拍照识别的食品",
          confidence: null,
          origin: "云端转录",
          quality: imageQuality,
        };
      } catch (error) {
        if (error.name === "AbortError") throw error;
        onProgress?.("云端未能可靠读取，正在使用本地识别…");
      }
    }
    let timer;
    try {
      const localRecognition = async () => {
        const options = {
          onProgress: (_value, message) => onProgress?.(message),
        };
        const first = await window.SACOCR.recognize(url, options);
        if (first.ok) return first;
        onProgress?.("正在重新核对配料行…");
        return window.SACOCR.recognize(url, { ...options, pageSegMode: 6 });
      };
      const result = await Promise.race([
        localRecognition(),
        new Promise((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error("本地识别超时，请换一张清晰图片或手动输入")),
            45000,
          );
        }),
      ]);
      return { ...result, origin: "本地 OCR", quality: imageQuality };
    } finally {
      clearTimeout(timer);
    }
  }

  async function recognizeNutrition(url, onProgress) {
    if (isCloudEnabled()) {
      onProgress?.("正在读取营养成分表…");
      try {
        return await request("nutrition", { image: await prepareImage(url) });
      } catch (error) {
        if (error.name === "AbortError") throw error;
        onProgress?.("正在改用本地识别…");
      }
    }
    const result = await recognizeLabelLocal(url, onProgress);
    const parsed = window.SACNutrition.parse(
      result.rawText || result.text || "",
    );
    if (!parsed)
      throw new Error("未读到明确的每 100 克营养表，请核对计量基准或手动填写");
    return parsed;
  }
  async function recognizeLabelLocal(url, onProgress) {
    return window.SACOCR.recognize(url, {
      pageSegMode: 6,
      onProgress: (_value, message) => onProgress?.(message),
    });
  }

  function isCloudEnabled() {
    return cloudEnabled && service.enabled;
  }
  function setCloudEnabled(value) {
    cloudEnabled = value === true && service.enabled;
    state.cloudPreferred = cloudEnabled;
    save();
    if (!cloudEnabled && questionController) stopAnswer();
    if (!cloudEnabled && activeRequestController)
      activeRequestController.abort();
    if (!cloudEnabled) window.NuviaRealtime?.stop?.(true);
    dispatch("nuvia:service", { ...service, checked: cloudEnabled });
    return cloudEnabled;
  }
  async function refreshService(options = {}) {
    try {
      const response = await fetch(apiUrl("/api/status"), { cache: "no-store" });
      const status = await response.json();
      service = {
        enabled: status.enabled === true,
        managed: status.managed === true,
        accessRequired: status.accessRequired === true,
        service: typeof status.service === "string" ? status.service : "",
        preset: typeof status.preset === "string" ? status.preset : "custom",
        presetLabel:
          typeof status.presetLabel === "string" ? status.presetLabel : "",
        model: typeof status.model === "string" ? status.model : "",
        realtimeReady: status.realtimeReady === true,
        realtimeModel:
          typeof status.realtimeModel === "string" ? status.realtimeModel : "",
        voice: typeof status.voice === "string" ? status.voice : "Cherry",
      };
      if (!service.enabled) {
        cloudEnabled = false;
      } else if (options.autoEnable === true || state.cloudPreferred === true) {
        cloudEnabled = true;
        if (options.autoEnable === true && !state.cloudPreferred) {
          state.cloudPreferred = true;
          save();
        }
      }
      dispatch("nuvia:service", { ...service, checked: cloudEnabled });
      return { ...service, checked: cloudEnabled };
    } catch {
      dispatch("nuvia:service", { ...service, checked: false });
      return { ...service, checked: false };
    }
  }
  function setMember(id) {
    const next = state.members.find((member) => member.id === id);
    if (!next) return;
    currentMember().interests = cleanInterests(preferences);
    stopAnswer();
    state.activeMember = id;
    preferences = next.interests.slice();
    awaitingGap = null;
    session.patch({ gaps: { asked: [], round: 0 } });
    notifyChanged();
  }
  function updateMember(id, updates) {
    const member = state.members.find((item) => item.id === id);
    if (!member) return false;
    if (typeof updates.name === "string" && updates.name.trim())
      member.name = updates.name.trim().slice(0, 16);
    if (typeof updates.avatar === "string") member.avatar = updates.avatar;
    notifyChanged();
    return true;
  }
  function setHealthSelections(id, values) {
    if (!state.members.some((member) => member.id === id)) return false;
    state.healthSelections[id] = cleanHealth(values);
    notifyChanged();
    return true;
  }
  function addMember(name) {
    const clean = String(name || "")
      .trim()
      .slice(0, 16);
    if (!clean || state.members.some((member) => member.name === clean))
      throw new Error("请输入一个不同的成员称呼");
    if (state.members.length >= 20) throw new Error("最多保存 20 个家庭成员");
    const member = {
      id: "member-" + crypto.randomUUID(),
      name: clean,
      avatar: "",
      interests: [],
    };
    state.members.push(member);
    setMember(member.id);
    return member;
  }
  function removeMember(id) {
    if (id === "self") return;
    if (state.activeMember === id) setMember("self");
    state.members = state.members.filter((member) => member.id !== id);
    delete state.healthSelections[id];
    notifyChanged();
  }
  function setIntake(id, intake) {
    if (!intake) delete state.intakes[id];
    else if (
      ["grams", "package"].includes(intake.mode) &&
      Number.isFinite(intake.value) &&
      intake.value > 0 &&
      intake.value <= (intake.mode === "package" ? 100 : 100000)
    )
      state.intakes[id] = { mode: intake.mode, value: intake.value };
    else throw new Error("请填写有效的食用量");
    notifyChanged();
  }
  function setOverride(id, updates) {
    if (!products.some((product) => product.id === id)) return;
    state.overrides[id] = { ...state.overrides[id], ...updates };
    notifyChanged();
  }
  function mergeInterests(values, clarify) {
    preferences = cleanInterests(preferences.concat(values));
    if (clarify?.lactose === "allergy" || values.includes("牛奶蛋白过敏"))
      preferences = preferences.filter((value) => value !== "乳糖不耐受");
    else if (
      clarify?.lactose === "intolerance" ||
      values.includes("乳糖不耐受")
    )
      preferences = preferences.filter((value) => value !== "牛奶蛋白过敏");
    notifyChanged();
  }
  async function parseIntent(text, apply = false) {
    let intent = window.SACAgent.parseIntent(text);
    if (
      !intent.intake ||
      !["grams", "package"].includes(intent.intake.mode) ||
      !(intent.intake.value > 0)
    )
      intent.intake = null;
    if (
      !intent.interests.length &&
      !intent.negated?.length &&
      !intent.aboutOthers?.length &&
      isCloudEnabled()
    ) {
      try {
        const extra = await request("intent", { text });
        const names = Array.isArray(extra.interests)
          ? extra.interests.filter((value) =>
              cfg.interests.some((item) => item.name === value),
            )
          : [];
        intent = {
          ...intent,
          interests: names.map((name) => ({ name, via: "云端意图识别" })),
          clarify: extra.clarify || intent.clarify,
        };
      } catch {}
    }
    if (apply) {
      mergeInterests(
        intent.interests.map((item) => item.name),
        intent.clarify,
      );
      if (
        intent.intake &&
        state.currentId &&
        ["grams", "package"].includes(intent.intake.mode) &&
        intent.intake.value > 0
      )
        setIntake(state.currentId, intent.intake);
    }
    return intent;
  }

  function factsFor(product, result) {
    if (result.ruleIds.includes("R-001"))
      return [
        "当前图片质量不足，配料与营养信息尚未可靠确认。请重新拍摄清晰、完整的配料表，不能据此给出配料结论。",
      ];
    const facts = [
      `当前商品：${product.name}，规格：${product.size || "未提供"}。来源：${product.source}，${product.verified ? "标记已核验" : "待实物核验"}。`,
      `当前家庭成员：${currentMember().name}；已设关注：${preferences.join("、") || "未设定"}。`,
    ];
    const list = product.input.ingredients;
    let line = "配料原文：";
    for (const ingredient of list) {
      if ((line + ingredient).length > 540) {
        facts.push(line);
        line = "配料原文（续）：";
      }
      line += ingredient + "、";
      if (facts.length >= 9) break;
    }
    if (line) facts.push(line);
    facts.push(
      `营养记录计量基准：${product.input.nutrition?.basis === "perServing" ? "每份" : "每 100 g"}。` +
        window.SACNutrition.fields
          .map(
            ([key, name, unit]) =>
              `${name}${product.input.nutrition?.[key] == null ? "未提供" : product.input.nutrition[key] + unit}`,
          )
          .join("，"),
    );
    for (const finding of result.findings.slice(0, 4))
      facts.push(finding.name + "：" + finding.why);
    for (const gap of result.uncertainties.slice(0, 2))
      facts.push("待确认：" + gap.detail);
    for (const intake of result.consumption || [])
      facts.push("食用量折算：" + JSON.stringify(intake));
    return facts
      .slice(0, 18)
      .map((text) =>
        text.length <= 600
          ? text
          : text.slice(0, 565) + "…（资料截断，不能据此排除成分）",
      );
  }
  function localReply(question, product, result) {
    if (result.ruleIds.includes("R-001")) return result.verdict.summary;
    if (/糖|甜/.test(question)) {
      const sugar = product.input.nutrition?.sugar;
      return sugar == null
        ? "当前记录没有提供糖含量，需要补充包装上的营养成分表。"
        : `这份记录的糖为 ${sugar} g，计量基准为${product.input.nutrition.basis === "perServing" ? "每份" : "每 100 g"}。请与当前包装核对。`;
    }
    if (/钠|盐/.test(question)) {
      const sodium = product.input.nutrition?.sodium;
      return sodium == null
        ? "这份记录没有提供钠含量，可以补充营养表后继续分析。"
        : `当前记录的钠为 ${sodium} mg，计量基准为${product.input.nutrition.basis === "perServing" ? "每份" : "每 100 g"}。`;
    }
    const matched = result.ingredients.find(
      (item) =>
        question.includes(item.raw) ||
        (item.kb?.aliases || []).some((name) => question.includes(name)),
    );
    if (matched)
      return matched.unknown
        ? `知识库尚未收录「${matched.raw}」，当前资料不足以确认它的作用。`
        : `${matched.raw}：${matched.kb.desc} 资料来源为 ${matched.kb.source || "原知识库"}。`;
    if (
      /多少|摄入|吃了|吃完|一次/.test(question) &&
      result.consumption?.length
    ) {
      const item = result.consumption[0];
      return typeof item.summary === "string"
        ? item.summary
        : `${product.name}的本次食用量已按当前设置折算，可以在商品详情的「食用量」查看结果和假设。`;
    }
    if (/比较|对比|区别/.test(question))
      return "在食品详情中点击「对比食品」，可以选择第二款查看配料、营养数值与计量基准。购物篮入口支持多件食品一起分析。";
    if (/配料|成分|里面/.test(question))
      return `「${product.name}」的记录含 ${product.input.ingredients.length} 项配料，包括${product.input.ingredients.slice(0, 6).join("、")}。${product.verified ? "" : "这份商品资料待核对实物标签。"}`;
    if (result.attention?.length) return result.attention[0].why;
    if (result.findings.length) return result.findings[0].why;
    return result.verdict.summary;
  }

  function recordTurn(question, answer, evidence, channel, product) {
    state.turns.push({
      id: crypto.randomUUID(),
      question,
      answer,
      evidence: evidence || [],
      channel,
      productId: product?.id || "",
      memberId: state.activeMember,
      at: Date.now(),
    });
    state.turns = state.turns.slice(-40);
    session.pushMessage({ role: "user", text: question, kind: "text" });
    session.pushMessage({
      role: "agent",
      text: answer,
      kind: "answer",
      meta: { evidence: evidence || [], channel },
    });
    save();
    dispatch("nuvia:turn", state.turns[state.turns.length - 1]);
    if (
      state.tts &&
      window.speechSynthesis &&
      document.visibilityState === "visible"
    ) {
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(answer);
      utterance.lang = "zh-CN";
      speechSynthesis.speak(utterance);
    }
  }

  function respondToGap(value) {
    if (!awaitingGap) return false;
    const product = getProduct();
    if (!product) return false;
    const option = (awaitingGap.options || []).find(
      (item) => item.value === value || item.label === value,
    );
    const intakeQuestion = ["G-INTAKE", "G-NUTRITION+G-INTAKE"].includes(
      awaitingGap.gapId,
    );
    if (
      !option &&
      !(intakeQuestion && /^\d+(?:\.\d+)?$/.test(value) && Number(value) > 0)
    )
      return false;
    const step = orchestrator.answer(
      awaitingGap,
      option ? option.value : value,
      { input: inputFor(product) },
    );
    const next = session.get();
    const nextInterests = next.profile.interests.slice();
    const nextClarify = { ...next.profile.clarify };
    const intake = next.intake;
    mergeInterests(nextInterests, nextClarify);
    if (
      intake &&
      ["grams", "package"].includes(intake.mode) &&
      intake.value > 0
    )
      setIntake(product.id, intake);
    awaitingGap = step.type === "question" ? step.action : null;
    return true;
  }

  async function answer(question) {
    const clean = String(question || "").trim();
    if (!clean) return;
    if (clean.length > 120) {
      toast("问题请控制在 120 字以内");
      return;
    }
    if (busy) {
      toast("正在回答上一条问题，请稍等");
      return;
    }
    const product = getProduct() || present(contextProduct);
    const node = document.querySelector("#answer-text");
    const label = document.querySelector(".answer-source");
    if (!product) {
      node.textContent =
        "先选择一款食品，或识别并核对镜头中的配料表，就可以继续问它的配料与营养信息。";
      label.textContent = "等待食品资料";
      return;
    }
    setProduct(product);
    busy = true;
    questionController = new AbortController();
    node.textContent = "正在结合当前商品资料回答…";
    label.textContent = isCloudEnabled() ? "云端问答" : "本地规则";
    try {
      respondToGap(clean);
      const intent = window.SACAgent.parseIntent(clean);
      if (intent.interests.length) {
        mergeInterests(
          intent.interests.map((item) => item.name),
          intent.clarify,
        );
      }
      if (
        intent.intake &&
        ["grams", "package"].includes(intent.intake.mode) &&
        intent.intake.value > 0
      ) {
        state.intakes[product.id] = {
          mode: intent.intake.mode,
          value: intent.intake.value,
        };
        save();
        analysisCache.clear();
      }
      const fresh = getProduct(product.id);
      const result = analyze(fresh);
      session.setProfile(profileFor());
      session.patch({ intake: inputFor(fresh).profile.intake || null });
      const step = orchestrator.step({ input: inputFor(fresh) });
      awaitingGap = step.type === "question" ? step.action : null;
      let reply = localReply(clean, fresh, result);
      let evidence = result.findings
        .slice(0, 3)
        .map((item) => item.name + "：" + item.why);
      let channel = "本地规则";
      const context = factsFor(fresh, result);
      const epoch = contextEpoch;
      if (isCloudEnabled()) {
        try {
          const response = await request(
            "chat",
            {
              question: clean,
              history: state.turns
                .filter(
                  (turn) =>
                    turn.productId === fresh.id &&
                    turn.memberId === state.activeMember,
                )
                .slice(-4)
                .map((turn) => ({
                  question: turn.question.slice(0, 120),
                  answer: turn.answer.slice(0, 600),
                })),
              facts: context,
            },
            questionController.signal,
          );
          if (
            JSON.stringify(context) !==
            JSON.stringify(
              factsFor(getProduct(fresh.id), analyze(getProduct(fresh.id))),
            )
          )
            throw new Error("商品资料已变化，请重新提问");
          reply = response.answer;
          evidence = response.evidence;
          channel = "云端问答 · 有据解读";
        } catch (error) {
          if (error.name === "AbortError" && questionController.signal.aborted)
            return;
          channel = "云端暂不可用 · 本地回答";
        }
      }
      if (
        questionController.signal.aborted ||
        epoch !== contextEpoch ||
        state.currentId !== fresh.id ||
        (currentPage !== "ai" && !document.querySelector('#detail-dialog[open] [data-detail-view="ai"]:not([hidden])'))
      )
        return;
      node.textContent = reply;
      label.textContent = channel;
      recordTurn(clean, reply, evidence, channel, fresh);
      dispatch("nuvia:gap", step);
    } finally {
      busy = false;
      questionController = null;
    }
  }

  function stopAnswer() {
    if (questionController) questionController.abort();
    if (busy) {
      const node = document.querySelector("#answer-text");
      if (node?.textContent === "正在结合当前商品资料回答…")
        node.textContent = "本次回答已停止，可以按当前食品和档案重新提问。";
    }
    if (window.speechSynthesis) speechSynthesis.cancel();
  }
  function clearTurns() {
    stopAnswer();
    state.turns = [];
    session.patch({ messages: [], gaps: { asked: [], round: 0 } });
    save();
    dispatch("nuvia:turn", null);
  }
  function setBasket(ids) {
    state.basket = [
      ...new Set(ids.filter((id) => products.some((item) => item.id === id))),
    ].slice(0, 12);
    save();
    dispatch("nuvia:workspace", state);
  }
  function basketReport() {
    return tools.call("analyze_basket", {
      items: state.basket.map((id) => inputFor(getProduct(id))),
      profile: profileFor(),
    });
  }
  function exportData() {
    save();
    return {
      format: "nuvia-illustration-data",
      version: 1,
      workspace: state,
      records: {
        favorites,
        history,
        preferences,
        customProducts: products.filter((item) =>
          item.id.startsWith("custom-"),
        ),
      },
    };
  }

  function restoreContext() {
    if (getProduct()) contextProduct = getProduct();
  }
  restoreContext();
  const runtime = {
    engine,
    tools,
    session,
    orchestrator,
    state,
    profile: profileFor,
    currentMember,
    healthOptions,
    present,
    getProduct,
    setProduct,
    inputFor,
    analyze,
    request,
    prepareImage,
    quality,
    recognizeLabel,
    recognizeNutrition,
    isCloudEnabled,
    setCloudEnabled,
    refreshService,
    getService: () => ({ ...service, checked: cloudEnabled }),
    setMember,
    updateMember,
    setHealthSelections,
    addMember,
    removeMember,
    setIntake,
    setOverride,
    mergeInterests,
    parseIntent,
    save,
    notifyChanged,
    invalidate,
    answer,
    stopAnswer,
    clearTurns,
    respondToGap,
    setBasket,
    basketReport,
    exportData,
  };
  window.NuviaRuntime = runtime;
  window.SACAgent.configure(cfg);
  window.SACGap.configure(cfg);
  save();
  renderProfile();
  refreshService();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopAnswer();
  });
  window.addEventListener("pagehide", stopAnswer);
})();
