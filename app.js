const iconPaths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  scan: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 12h10"/>',
  arrowUpRight: '<path d="M7 17 17 7M7 7h10v10"/>',
  arrowLeft: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  leafVein:
    '<path d="M19 4C11.5 4 5.5 9.2 5.5 16.5c7.3 0 13.5-5.2 13.5-12.5Z"/><path d="M4.5 19.5 15 9"/><path d="M10 14 9.2 10.5"/><path d="M12.6 11.4 16 12.2"/>',
  dumbbell:
    '<rect x="3.2" y="9.5" width="2.2" height="5" rx="1"/><rect x="5.8" y="7.8" width="2.5" height="8.4" rx="1.1"/><rect x="15.7" y="7.8" width="2.5" height="8.4" rx="1.1"/><rect x="18.6" y="9.5" width="2.2" height="5" rx="1"/><path d="M8.3 12h7.4"/>',
  wheat:
    '<path d="M12 21V3.5"/><path d="M12 8.2c-2.5-.5-4-1.9-4-3.9 2.2.1 3.7 1.3 4 3.9Z"/><path d="M12 8.2c2.5-.5 4-1.9 4-3.9-2.2.1-3.7 1.3-4 3.9Z"/><path d="M12 13.2c-2.6-.5-4.1-2-4.1-4 2.3.1 3.8 1.3 4.1 4Z"/><path d="M12 13.2c2.6-.5 4.1-2 4.1-4-2.3.1-3.8 1.3-4.1 4Z"/><path d="M12 18c-2.4-.5-3.8-1.8-3.8-3.6 2.1.1 3.5 1.2 3.8 3.6Z"/><path d="M12 18c2.4-.5 3.8-1.8 3.8-3.6-2.1.1-3.5 1.2-3.8 3.6Z"/>',
  sugarCubes:
    '<path d="M12 3.2 15.8 5.2v4.1L12 11.3 8.2 9.3V5.2L12 3.2Z"/><path d="M8.2 5.2 12 7.2l3.8-2M12 7.2v4.1"/><path d="M7.6 10.6 11.4 12.6v4.4L7.6 19 3.8 17v-4.4l3.8-2Z"/><path d="M3.8 12.6 7.6 14.6l3.8-2M7.6 14.6V19"/><path d="M16.4 10.6 20.2 12.6V17L16.4 19l-3.8-2v-4.4l3.8-2Z"/><path d="M12.6 12.6l3.8 2 3.8-2M16.4 14.6V19"/>',
  saltShaker:
    '<path d="M8.4 8.5h7.2l1.6 10.2a2 2 0 0 1-2 2.3H8.8a2 2 0 0 1-2-2.3L8.4 8.5Z"/><path d="M9.1 8.5V6.6A2.6 2.6 0 0 1 11.7 4h.6a2.6 2.6 0 0 1 2.6 2.6v1.9"/><path d="M10.8 13.3h.01M13.5 14.6h.01M11.6 16.8h.01" stroke-width="2.1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  milk: '<path d="M8 3h8v4l3 4v10H5V11l3-4Zm0 4h8M5 11h14M8 16h8"/>',
  cookie:
    '<path d="M20 12a4 4 0 0 1-5-5 4 4 0 0 1-4-4A9 9 0 1 0 21 13Z"/><path d="M7 9h.01M8 16h.01M14 17h.01M11 12h.01" stroke-width="3"/>',
  bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z"/>',
  home: '<path d="m3 10 9-8 9 8v11h-6v-7H9v7H3Z"/>',
  sparkles:
    '<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8ZM20 2v4m-2-2h4"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2Z"/>',
  flip: '<path d="M3 8h4l2-3h6l2 3h4v12H3Zm7 4a4 4 0 0 1 6 3m0-3v3h-3m1 3a4 4 0 0 1-6-3m0 3v-3h3"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v14H3Z"/><circle cx="12" cy="13" r="4"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
  aperture:
    '<circle cx="12" cy="12" r="9"/><path d="m7 4 5 8m8-6-8 6m9 6-9-6m0 9v-9m-9 6 9-6m-9-6 9 6"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 16h10"/>',
  image:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m21 15-6-6L3 21"/>',
  droplet: '<path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z"/>',
  sliders: '<path d="M4 5h16M4 12h16M4 19h16M8 2v6m8 1v6m-6 1v6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  leaf: '<path d="M21 3C8 1 1 9 6 17s16 3 15-14ZM4 21 17 8"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v6l4 2"/>',
  heart: '<path d="M20.8 8.2c0 4.6-5.1 8.5-8.8 11.2C8.3 16.7 3.2 12.8 3.2 8.2a4.7 4.7 0 0 1 8.8-2.3 4.7 4.7 0 0 1 8.8 2.3Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || iconPaths.info}</svg>`;
}

document.querySelectorAll("[data-icon]").forEach((node) => {
  node.innerHTML = icon(node.dataset.icon);
});

const foodCatalog = window.NuviaFoodCatalog;
const products = foodCatalog.records;
function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
}
const productById = (id) => {
  const product = products.find((item) => item.id === id);
  return window.NuviaRuntime ? window.NuviaRuntime.present(product) : product;
};
const asset = (product) =>
  `assets/${product.category === "drink" ? "drink" : product.category === "pantry" ? "jar" : product.art}-illustration.svg`;
const stateKey =
  (window.accountPrefix || "") + "nuvia-independent-illustration-preview-v1";
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(stateKey) || "{}") || {};
} catch {}
for (const record of Array.isArray(saved.customProducts)
  ? saved.customProducts
  : []) {
  if (
    !record ||
    typeof record.id !== "string" ||
    !/^custom-[a-f0-9-]+$/.test(record.id) ||
    typeof record.name !== "string" ||
    !Array.isArray(record.input?.ingredients) ||
    !record.input.ingredients.every((item) => typeof item === "string")
  )
    continue;
  const ingredients = record.input.ingredients
    .slice(0, 120)
    .map((item) => item.slice(0, 200));
  const name = record.name.slice(0, 40);
  products.push({
    id: record.id,
    name,
    kind:
      record.kind === "图片识别"
        ? "图片识别"
        : record.source === "Open Food Facts"
          ? "条码记录"
          : "手动录入",
    category: ["milk", "snack", "drink", "pantry"].includes(record.category)
      ? record.category
      : "pantry",
    size:
      typeof record.size === "string" ? record.size.slice(0, 40) : "规格未提供",
    code:
      typeof record.code === "string" && /^\d{8,14}$/.test(record.code)
        ? record.code
        : undefined,
    art: "biscuit",
    color: "nut",
    ingredients: ingredients.join("、"),
    source: [
      "Open Food Facts",
      "本地 OCR · 用户核对",
      "云端转录 · 用户核对",
    ].includes(record.source)
      ? record.source
      : "用户确认的配料文字",
    sourceUrl: /^https:\/\/world\.openfoodfacts\.org\/product\/\d+$/.test(
      record.sourceUrl || "",
    )
      ? record.sourceUrl
      : undefined,
    verified: false,
    input: {
      product: { name, origin: "手动确认" },
      ingredients,
      image:
        record.input.image && typeof record.input.image.confidence === "number"
          ? {
              confidence: Math.max(
                0,
                Math.min(1, record.input.image.confidence),
              ),
              quality: {
                blur: record.input.image.quality?.blur === true,
                glare: record.input.image.quality?.glare === true,
                smallText: record.input.image.quality?.smallText === true,
              },
            }
          : undefined,
      nutrition: null,
      hasAllergenAdvisory: record.input.hasAllergenAdvisory === true,
    },
  });
}
let favorites = Array.isArray(saved.favorites)
  ? saved.favorites.filter(productById)
  : [];
let history = Array.isArray(saved.history)
  ? saved.history.filter(productById)
  : [];
const preferenceNames = window.NuviaConfig.interests.map((item) => item.name);
const oldPreferenceNames = {
  糖含量: "控糖",
  钠含量: "控钠",
  乳成分: "牛奶蛋白过敏",
  坚果成分: "坚果过敏",
};
let preferences = Array.isArray(saved.preferences)
  ? saved.preferences
      .map((value) => oldPreferenceNames[value] || value)
      .filter((value) => preferenceNames.includes(value))
  : [];
let category = "all";
let currentPage = "home";
let contextProduct = null;
let toastTimeout;
let mediaStream = null;
let mediaOwner = null;
let mediaGeneration = 0;
let facingMode = "environment";
let frozen = false;
let recognition = null;
let uploadedUrl = null;
const shell = document.querySelector(".app-shell");
const detailDialog = document.querySelector("#detail-dialog");
const sheetDialog = document.querySelector("#sheet-dialog");
const sheetContent = document.querySelector("#sheet-content");
const cameraVideo = document.querySelector("#camera-video");
const frozenFrame = document.querySelector("#frozen-frame");
const searchInput = document.querySelector("#search-input");

function persist() {
  try {
    localStorage.setItem(
      stateKey,
      JSON.stringify({
        favorites,
        history,
        preferences,
        customProducts: products.filter((item) =>
          item.id.startsWith("custom-"),
        ),
      }),
    );
  } catch {
    toast("浏览器未允许本地保存，本次仍可体验");
  }
}

function toast(message) {
  const element = document.querySelector("#toast");
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    element.hidden = true;
  }, 3500);
}

const catalogCategories = [
  {
    id: "milk",
    name: "纯牛奶",
    parent: "milk",
    color: "milk",
    art: "assets/milk-illustration.svg",
    icon: "milk",
  },
  {
    id: "biscuit",
    name: "饼干",
    parent: "snack",
    color: "nut",
    art: "assets/biscuit-illustration.svg",
    icon: "cookie",
  },
  {
    id: "chips",
    name: "薯片",
    parent: "snack",
    color: "soda",
    art: "assets/biscuit-illustration.svg",
    icon: "cookie",
  },
  {
    id: "water",
    name: "饮用水",
    parent: "drink",
    color: "pantry",
    art: "assets/drink-illustration.svg",
    icon: "droplet",
  },
  ...[
    ["tea","茶饮料","drink","drink","milk"],
    ["instant","方便面","pantry","jar","nut"],
    ["mochi","麻薯","snack","biscuit","pantry"],
    ["soy","酱油","pantry","jar","soda"],
    ["vinegar","食醋","pantry","jar","milk"],
    ["noodles","面条","pantry","jar","pantry"],
    ["candy","糖果","snack","biscuit","nut"],
  ].map(([id,name,parent,art,color]) => ({
    id,name,parent,color,art:`assets/${art}-illustration.svg`,
    icon:parent === "snack" ? "cookie" : parent === "drink" ? "droplet" : "leaf",
  })),
];

function catalogTypeFor(item) {
  if (item.catalogType) return item.catalogType;
  const name = item.name || "";
  if (/纯牛奶|纯牛乳/.test(name) && !/饮料|酸奶|乳饮/.test(name)) return "milk";
  if (/饼干|曲奇/.test(name) && !/蛋糕/.test(name)) return "biscuit";
  if (/薯片|土豆片/.test(name)) return "chips";
  if (/饮用水|纯净水|矿泉水|矿物质水/.test(name) && !/苏打|气泡/.test(name))
    return "water";
  if (/冰红茶|东方树叶|茶饮料|茶π/.test(name)) return "tea";
  if (/方便面|红烧牛肉面/.test(name)) return "instant";
  if (/酱油|生抽|老抽/.test(name)) return "soy";
  if (/香醋|陈醋/.test(name)) return "vinegar";
  return "";
}

function catalogMatches() {
  const query = searchInput.value.trim().toLowerCase();
  const visible = products.filter(item => !item.sample && (!item.code || foodCatalog.key(item.code)));
  if (!query) return visible;
  const exact = foodCatalog.find(query);
  if (exact) return [productById(exact.id)];
  return visible
    .map((item) =>
      window.NuviaRuntime ? window.NuviaRuntime.present(item) : item,
    )
    .filter((item) =>
      `${item.name} ${item.brand || ""} ${item.kind} ${item.code || ""} ${item.ingredients}`
        .toLowerCase()
        .includes(query),
    );
}

function productPhoto(item) {
  const url = (window.NuviaProductPhotos || {})[item.code] || item.photo || "";
  return /^(?:assets\/product-photos\/\d{8,14}\.jpg|https:\/\/images\.openfoodfacts\.org\/)/.test(
    url,
  )
    ? url
    : "";
}

function openCatalogCategory(id, page = 0) {
  const group = catalogCategories.find((item) => item.id === id);
  if (!group) return;
  const items = catalogMatches()
    .filter((item) => catalogTypeFor(item) === id)
    .sort((a, b) => Number(/[一-龥]/.test(b.name)) - Number(/[一-龥]/.test(a.name)) || Number(!!productPhoto(b)) - Number(!!productPhoto(a)));
  const maxPage = Math.max(0, Math.ceil(items.length / 20) - 1);
  const current = Math.min(Math.max(0, page), maxPage);
  const slice = items.slice(current * 20, current * 20 + 20);
  const nameCounts = new Map();
  for (const item of items)
    nameCounts.set(item.name, (nameCounts.get(item.name) || 0) + 1);
  openSheet(
    group.name,
    `<p class="sheet-copy">${items.length} 款食品 · 第 ${current + 1} 页</p><div class="catalog-result-list">${slice
      .map((item, index) => {
        const photo = productPhoto(item);
        const displayName =
          item.name +
          (nameCounts.get(item.name) > 1 && item.code
            ? ` · ${item.code.slice(-4)}`
            : "");
        return `<button class="catalog-result-row" data-product="${escapeHTML(item.id)}" style="--card-index:${index}" aria-label="查看${escapeHTML(displayName)}"><span class="catalog-row-photo">${photo ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(item.name)}包装图" loading="lazy" referrerpolicy="no-referrer" data-photo-fallback="${asset(item)}">` : `<img src="${asset(item)}" alt="该商品暂无包装图">`}</span><span class="catalog-row-copy"><strong>${escapeHTML(displayName)}</strong><small>${escapeHTML(group.name)} · ${escapeHTML(item.size)}</small><em>${escapeHTML(item.source)} · ${item.verified ? "已核对" : "待核对包装"}</em></span>${icon("chevronRight")}</button>`;
      })
      .join(
        "",
      )}</div>${items.length > 20 ? `<div class="catalog-pagination"><button data-catalog-page="${current - 1}" data-catalog-group="${id}" ${current === 0 ? "disabled" : ""}>上一页</button><span>${current + 1} / ${maxPage + 1}</span><button data-catalog-page="${current + 1}" data-catalog-group="${id}" ${current === maxPage ? "disabled" : ""}>下一页</button></div>` : ""}`,
  );
}

function renderProducts() {
  const query = searchInput.value.trim();
  const matching = catalogMatches();
  const more = document.querySelector("#barcode-more");
  more.hidden = query.length < 2 || !matching.length || !!foodCatalog.find(query);
  more.textContent = foodCatalog.key(query) ? "查询此条码 →" : "查找更多中文商品 →";
  document.querySelector("#clear-search").hidden = !query;
  const carousel = document.querySelector("#product-carousel");
  if (!query) {
    carousel.innerHTML = catalogCategories
      .filter((group) => category === "all" || group.parent === category)
      .map((group, index) => {
        const amount = matching.filter(
          (item) => catalogTypeFor(item) === group.id,
        ).length;
        return `<button class="catalog-category-card ${group.color}" data-open-category="${group.id}" style="--card-index:${index}" aria-label="查看${group.name}，${amount}款食品"><span class="catalog-card-icon">${icon(group.icon)}</span><img src="${group.art}" alt="" class="catalog-card-art"><span class="catalog-card-info"><strong>${group.name}</strong><small>${amount} 款食品 ${icon("arrowUpRight")}</small></span></button>`;
      })
      .join("");
  } else {
    carousel.innerHTML = matching.length
      ? matching
          .map(
            (item, index) =>
              `<article class="product-card ${item.color}" style="--card-index:${index}"><button class="product-open" data-product="${escapeHTML(item.id)}" aria-label="查看${escapeHTML(item.name)}的配料"><span class="product-symbol">${icon(item.category === "milk" ? "milk" : "cookie")}</span><img class="product-photo" src="${asset(item)}" alt="食品手绘插画"><strong>${escapeHTML(item.name)}</strong><span class="product-meta">${escapeHTML(item.size)} · ${escapeHTML(item.kind)}${icon("arrowUpRight")}</span></button><button class="favorite-button ${favorites.includes(item.id) ? "saved" : ""}" data-favorite="${escapeHTML(item.id)}" aria-label="${favorites.includes(item.id) ? "取消收藏" : "收藏"}${escapeHTML(item.name)}" aria-pressed="${favorites.includes(item.id)}">${icon("bookmark")}</button></article>`,
          )
          .join("")
      : `<div class="carousel-empty"><div><p>暂未找到相关配料记录</p><button id="lookup-cn-name">${foodCatalog.key(query) ? "查询此条码" : "查找中文商品"}</button><button id="online-food-search">联网查询食品</button><button id="reset-search">查看全部食品</button></div></div>`;
  }
  carousel.scrollLeft = 0;
}

function recentRow(item) {
  return `<button class="recent-item" data-product="${item.id}"><img src="${asset(item)}" alt=""><div><strong>${escapeHTML(item.name)}</strong><p>${escapeHTML(item.size)} · ${escapeHTML(item.kind)}</p></div>${icon("chevronRight")}</button>`;
}

function familyAvatar(member, activeId) {
  const avatar = document.createElement("span");
  avatar.className = "family-avatar-item";
  avatar.classList.toggle("is-active", member.id === activeId);
  avatar.title = member.name;
  if (member.avatar) {
    const image = document.createElement("img");
    image.src = member.avatar;
    image.alt = "";
    avatar.append(image);
  } else avatar.textContent = member.name.slice(0, 1).toUpperCase();
  return avatar;
}

function renderFamilyPreview() {
  const runtime = window.NuviaRuntime;
  if (!runtime) return;
  const members = runtime.state.members;
  const visible = members.length > 1;
  const card = document.querySelector("#profile-family-open");
  card.hidden = !visible;
  document.querySelector(".profile-banner").classList.toggle("has-family", visible);
  if (!visible) return;
  const createList = (target, limit) => {
    const avatars = members.slice(0, limit).map((member) => familyAvatar(member, runtime.state.activeMember));
    if (members.length > limit) {
      const extra = document.createElement("span");
      extra.className = "family-avatar-item family-avatar-extra";
      extra.textContent = `+${members.length - limit}`;
      avatars.push(extra);
    }
    target.replaceChildren(...avatars);
  };
  createList(document.querySelector("#profile-family-avatar-list"), 4);
  card.setAttribute("aria-label", `查看家庭成员，共 ${members.length} 人`);
}

function renderProfile() {
  const signedIn = Boolean(window.accountPrefix);
  document.querySelector(".profile-guest-content").hidden = signedIn;
  document.querySelector(".profile-user-content").hidden = !signedIn;
  if (signedIn && window.NuviaRuntime) {
    const members = window.NuviaRuntime.state.members;
    const self = members.find((member) => member.id === "self") || members[0];
    const email = sessionStorage.getItem("nuvia.preview.email") || "";
    const name = self.name === "我" ? email.split("@")[0] || "你" : self.name;
    for (const avatar of ["#profile-user-avatar", "#home-user-avatar"]) {
      const target = document.querySelector(avatar);
      const content = self.avatar ? document.createElement("img") : document.createElement("span");
      if (self.avatar) {
        content.src = self.avatar;
        content.alt = "";
      } else content.textContent = name.slice(0, 1).toUpperCase();
      target.replaceChildren(content);
    }
    document.querySelector("#profile-display-name").textContent = `你好，${name}`;
    const health = window.NuviaRuntime.state.healthSelections?.[self.id] || [];
    document.querySelector("#profile-interest-count").textContent =
      `关注 ${new Set([...self.interests, ...health]).size} 项`;
    document.querySelector("#profile-family-count").textContent =
      `家庭 ${members.length} 人`;
    document.querySelector("#home-user-avatar").setAttribute("aria-label", `打开${name}的个人页面`);
  } else if (!signedIn) {
    const homeAvatar = document.querySelector("#home-user-avatar");
    const brand = document.createElement("img");
    brand.className = "home-brand-avatar";
    brand.src = "assets/nuvia-blue.svg";
    brand.alt = "";
    homeAvatar.replaceChildren(brand);
    homeAvatar.setAttribute("aria-label", "打开我的页面");
  }
  document.querySelector("#favorite-count").textContent = favorites.length;
  document.querySelector("#history-count").textContent = history.length;
  document.querySelector("#upload-count").textContent = products.filter((item) => item.id.startsWith("custom-")).length;
  document.querySelector("#health-count").textContent = window.NuviaRuntime?.state.healthSelections?.[window.NuviaRuntime.state.activeMember]?.length || 0;
  renderFamilyPreview();
  document.querySelectorAll("[data-pref]").forEach((button) => {
    const selected = preferences.includes(button.dataset.pref);
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", selected);
  });
  document.querySelector("#recent-list").innerHTML = history.length
    ? recentRow(productById(history[0]))
    : `<div class="recent-empty">${icon("history")}查看一款食品后，会在这里留下记录</div>`;
}

function goPage(page) {
  if (!["home", "ai", "profile"].includes(page)) return;
  document.querySelector("#toast").hidden = true;
  if (page !== "ai") {
    window.NuviaRealtime?.stop(true);
    stopMedia();
    if (recognition) recognition.abort();
  }
  if (page !== "ai") window.NuviaRuntime?.stopAnswer();
  currentPage = page;
  if (location.hash !== `#${page}`)
    window.history.replaceState(null, "", `#${page}`);
  document.querySelectorAll(".page").forEach((node) => {
    node.hidden = node.id !== `${page}-page`;
  });
  document.querySelectorAll(".nav-item").forEach((node) => {
    const active = node.dataset.page === page;
    node.classList.toggle("active", active);
    if (active) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  });
  shell.classList.toggle("ai-active", page === "ai");
  document.title = `Nuvia · ${page === "ai" ? "AI 视频对话" : page === "profile" ? "我的" : "首页"}`;
  renderProfile();
}

function openSheet(title, content) {
  sheetContent.innerHTML = `<div class="sheet-title"><h2>${title}</h2><button data-close-sheet aria-label="关闭">${icon("x")}</button></div>${content}`;
  if (!sheetDialog.open) sheetDialog.showModal();
}

const installButton = document.querySelector("#install-iphone");
const appDisplay = window.matchMedia("(display-mode: standalone)");
const isIPhone = /iPhone|iPod/.test(navigator.userAgent);

function syncAppDisplay() {
  const standalone = appDisplay.matches || navigator.standalone === true;
  document.documentElement.dataset.appDisplay = standalone ? "standalone" : "browser";
  installButton.hidden = !isIPhone || standalone;
}

syncAppDisplay();
appDisplay.addEventListener?.("change", syncAppDisplay);
installButton.addEventListener("click", () => {
  openSheet(
    "添加到 iPhone 主屏幕",
    `<ol class="iphone-install-steps">
      <li>在 Safari 打开 Nuvia，然后点「分享」。</li>
      <li>选择「添加到主屏幕」。</li>
      <li>如果看到「作为网页 App 打开」，请开启，然后点「添加」。</li>
    </ol>
    <button type="button" class="primary-button sheet-button" data-close-sheet>知道了</button>`,
  );
});

function openCollection(kind) {
  const ids = kind === "favorites" ? favorites : kind === "uploads" ? products.filter((item) => item.id.startsWith("custom-")).map((item) => item.id) : history;
  openSheet(
    kind === "favorites" ? "我的收藏" : kind === "uploads" ? "我的上传" : "浏览记录",
    `<div class="sheet-list">${ids.length ? ids.map((id) => recentRow(productById(id))).join("") : `<p class="sheet-empty">${kind === "favorites" ? "点击商品卡片上的书签，收藏感兴趣的食品。" : kind === "uploads" ? "还没有自己添加的食品。可以在首页拍摄包装或手动录入。" : "查看商品后，记录会出现在这里。"}</p>`}</div>`,
  );
}

function showProduct(id) {
  if (window.NuviaIntegration) window.NuviaIntegration.showProduct(id);
}

function toggleFavorite(id) {
  if (!productById(id)) return;
  const adding = !favorites.includes(id);
  favorites = adding
    ? [...favorites, id]
    : favorites.filter((value) => value !== id);
  persist();
  renderProducts();
  renderProfile();
  document.querySelectorAll(`[data-favorite="${id}"]`).forEach((button) => {
    button.classList.toggle("is-saved", adding);
    button.setAttribute("aria-pressed", adding);
    button.setAttribute(
      "aria-label",
      `${adding ? "取消收藏" : "收藏"}${productById(id).name}`,
    );
  });
  toast(adding ? "已收藏，可以在「我的」里找到" : "已取消收藏");
}

function resetAiCamera() {
  cameraVideo.hidden = true;
  cameraVideo.srcObject = null;
  frozenFrame.hidden = true;
  frozenFrame.removeAttribute("src");
  document.querySelector("#sample-scene").hidden = false;
  document.querySelector(".ai-view-title").classList.remove("camera-open");
  const status = document.querySelector("#camera-status");
  status.classList.remove("live");
  status.innerHTML = "<span></span>相机未开启";
  const toggle = document.querySelector("#camera-toggle");
  toggle.setAttribute("aria-label", "开启相机");
  toggle.innerHTML = `<span>${icon("camera")}</span><small>开启相机</small>`;
  document.querySelector("#freeze-button small").textContent = "定格画面";
  frozen = false;
}

function stopMedia() {
  mediaGeneration++;
  if (mediaStream) mediaStream.getTracks().forEach((track) => track.stop());
  mediaStream = null;
  mediaOwner = null;
  resetAiCamera();
}

async function startMedia(owner) {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast(
      window.isSecureContext
        ? "当前环境无法打开相机，可以上传图片体验"
        : "手机浏览器需使用 https:// 链接才能开启相机，请切换 HTTPS 链接",
    );
    return false;
  }
  stopMedia();
  const generation = mediaGeneration;
  const button =
    owner === "ai"
      ? document.querySelector("#camera-toggle")
      : document.querySelector("#scan-camera");
  if (button) button.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 } },
      audio: false,
    });
    if (
      generation !== mediaGeneration ||
      (owner === "ai" && currentPage !== "ai") ||
      (owner === "scan" && !sheetDialog.open)
    ) {
      stream.getTracks().forEach((track) => track.stop());
      return false;
    }
    mediaStream = stream;
    mediaOwner = owner;
    const video =
      owner === "ai" ? cameraVideo : document.querySelector("#scan-video");
    if (!video) {
      stopMedia();
      return false;
    }
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    if (owner === "ai") {
      document.querySelector("#sample-scene").hidden = true;
      document.querySelector(".ai-view-title").classList.add("camera-open");
      const status = document.querySelector("#camera-status");
      status.classList.add("live");
      status.innerHTML = "<span></span>相机已开启 · 可定格识别";
      button.setAttribute("aria-label", "关闭相机");
      button.innerHTML = `<span>${icon("camera")}</span><small>关闭相机</small>`;
    } else {
      document.querySelector("#scan-capture").hidden = false;
      button.textContent = "重新打开相机";
    }
    return true;
  } catch (error) {
    if (generation === mediaGeneration) stopMedia();
    const messages = {
      NotAllowedError: "相机权限未开启，可以在浏览器设置中允许，也可以上传图片",
      NotFoundError: "没有找到摄像头，可以上传图片体验",
      NotReadableError: "摄像头暂时不可用，请检查是否被其他应用占用",
    };
    toast(messages[error.name] || "相机启动失败，可以上传图片体验");
    return false;
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}

function capture(video) {
  if (!video.videoWidth || !video.videoHeight) {
    toast("画面还在准备中，请稍等");
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function freezeFrame() {
  if (frozen) {
    frozenFrame.hidden = true;
    cameraVideo.hidden = false;
    frozen = false;
    document.querySelector("#freeze-button small").textContent = "定格画面";
    document.querySelector("#camera-status").innerHTML =
      "<span></span>相机已开启 · 可定格识别";
    return;
  }
  if (!mediaStream || mediaOwner !== "ai") {
    toast("先开启相机，再定格当前画面");
    return;
  }
  const image = capture(cameraVideo);
  if (!image) return;
  frozenFrame.src = image;
  frozenFrame.hidden = false;
  cameraVideo.hidden = true;
  frozen = true;
  document.querySelector("#freeze-button small").textContent = "继续取景";
  document.querySelector("#camera-status").innerHTML =
    "<span></span>画面已定格 · 相机仍开启";
}

function demoAnswer(question) {
  if (window.NuviaRealtime?.isActive()) {
    window.NuviaRealtime.sendText(question);
    return;
  }
  window.NuviaIntegration.answer(question);
}

function voiceInput() {
  if (recognition) {
    recognition.stop();
    return;
  }
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    toast("这个浏览器暂不支持语音输入，可以打字提问");
    openQuestion();
    return;
  }
  recognition = new SpeechRecognition();
  recognition.lang = "zh-CN";
  recognition.interimResults = false;
  recognition.onstart = () => {
    document.querySelector("#mic-button").classList.add("listening");
    document
      .querySelector("#mic-button")
      .setAttribute("aria-label", "停止语音输入");
    document.querySelector("#mic-state").textContent = "正在聆听，再点一下结束";
  };
  recognition.onresult = (event) => demoAnswer(event.results[0][0].transcript);
  recognition.onerror = (event) => {
    if (event.error !== "aborted") toast("语音暂时不可用，可以打字提问");
  };
  recognition.onend = () => {
    recognition = null;
    document.querySelector("#mic-button").classList.remove("listening");
    document
      .querySelector("#mic-button")
      .setAttribute("aria-label", "开始语音输入");
    document.querySelector("#mic-state").textContent = "点按麦克风说话";
  };
  try {
    recognition.start();
  } catch {
    recognition = null;
    toast("语音启动失败，可以打字提问");
  }
}

function unlockAiIfNeeded() {
  if (!window.NuviaRuntime?.getService().accessRequired) return false;
  window.dispatchEvent(new Event("nuvia:unlock-ai"));
  return true;
}

function openQuestion() {
  if (unlockAiIfNeeded()) return;
  openSheet(
    "想了解什么？",
    `<p class="sheet-copy">可以聊聊镜头里的食品，或继续询问当前商品。</p><form id="question-form"><textarea class="sheet-input" id="question-input" aria-label="输入问题" placeholder="例如，这个配料表怎么看？" maxlength="120" required></textarea><button class="primary-button sheet-button" type="submit">发送问题 ${icon("arrowUpRight")}</button></form><p class="sheet-preview-notice">回答会结合当前食品资料，请以包装信息为准。</p>`,
  );
  document.querySelector("#question-input").focus();
}

function openScan() {
  openSheet(
    "扫描配料表",
    `<p class="sheet-copy">把包装上的配料表完整放进镜头，也可以上传图片。</p><video id="scan-video" class="scan-preview-video" autoplay playsinline muted hidden></video><button class="primary-button sheet-button" id="scan-camera">${icon("camera")}打开相机</button><button class="primary-button sheet-button" id="scan-capture" hidden>定格配料表</button><button class="sheet-button sheet-secondary" id="scan-barcode-instead">扫商品条形码</button><button class="sheet-button sheet-secondary" id="scan-upload">上传配料表图片</button><button class="sheet-button sheet-secondary" id="manual-entry">手动输入配料</button><p class="sheet-preview-notice">拍摄或上传后先识别、核对文字，再进行规则分析。</p>`,
  );
}

function openManual() {
  if (mediaOwner === "scan") stopMedia();
  openSheet(
    "输入配料表",
    `<p class="sheet-copy">粘贴包装上的完整配料，确认后查看分析。</p><form id="manual-form"><label class="field-label" for="manual-name">食品名称（选填）</label><input class="single-input" id="manual-name" maxlength="40" placeholder="例如，原味牛奶"><label class="field-label" for="manual-input">配料表</label><textarea class="sheet-input" id="manual-input" aria-label="配料表内容" placeholder="例如，生牛乳、乳糖酶" maxlength="2000" required></textarea><button class="primary-button sheet-button" type="submit">分析配料 ${icon("arrowUpRight")}</button></form>`,
  );
  document.querySelector("#manual-input").focus();
}

function imagePreview(url, title) {
  if (mediaOwner === "scan") stopMedia();
  window.NuviaIntegration.previewImage(url, title);
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.page) goPage(button.dataset.page);
  if (button.dataset.category) {
    category = button.dataset.category;
    document.querySelectorAll("[data-category]").forEach((node) => {
      node.classList.toggle("active", node === button);
      node.setAttribute("aria-selected", node === button);
    });
    renderProducts();
  }
  if (button.dataset.openCategory)
    openCatalogCategory(button.dataset.openCategory);
  if (button.dataset.catalogGroup && button.dataset.catalogPage)
    openCatalogCategory(
      button.dataset.catalogGroup,
      Number(button.dataset.catalogPage),
    );
  if (button.dataset.favorite) toggleFavorite(button.dataset.favorite);
  if (button.dataset.product) showProduct(button.dataset.product);
  if (button.dataset.detailPage) {
    detailDialog.close();
    goPage(button.dataset.detailPage);
  }
  if (button.hasAttribute("data-metric-toggle")) {
    const item = button.closest(".detail-metric");
    if (item) {
      const willOpen = !item.classList.contains("is-open");
      item
        .closest(".detail-metrics")
        ?.querySelectorAll(".detail-metric.is-open")
        .forEach((other) => {
          if (other !== item) {
            other.classList.remove("is-open");
            other
              .querySelector("[data-metric-toggle]")
              ?.setAttribute("aria-expanded", "false");
          }
        });
      item.classList.toggle("is-open", willOpen);
      button.setAttribute("aria-expanded", String(willOpen));
    }
    return;
  }
  if (button.hasAttribute("data-scroll-metrics"))
    document.querySelector("#detail-metrics")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  if (button.hasAttribute("data-close-sheet")) sheetDialog.close();
  if (button.hasAttribute("data-close-detail")) detailDialog.close();
  if (button.dataset.pref) {
    const value = button.dataset.pref;
    preferences = preferences.includes(value)
      ? preferences.filter((item) => item !== value)
      : [...preferences, value];
    if (value === "乳糖不耐受")
      preferences = preferences.filter((item) => item !== "牛奶蛋白过敏");
    if (value === "牛奶蛋白过敏")
      preferences = preferences.filter((item) => item !== "乳糖不耐受");
    persist();
    renderProfile();
  }
  if (button.dataset.question) demoAnswer(button.dataset.question);
  if (button.dataset.askProduct) {
    contextProduct = productById(button.dataset.askProduct);
    detailDialog.close();
    goPage("ai");
    document.querySelector("#answer-text").textContent =
      `想了解「${contextProduct.name}」的哪一部分？可以打开相机，或打字提问。`;
  }
  const actions = {
    "scan-button": openScan,
    "lookup-cn-name": () => window.NuviaIntegration.searchBarcodeNames(searchInput.value.trim()),
    "barcode-more": () => window.NuviaIntegration.searchBarcodeNames(searchInput.value.trim()),
    "scan-camera": () => startMedia("scan"),
    "manual-entry": openManual,
    "clear-search": () => {
      searchInput.value = "";
      renderProducts();
      searchInput.focus();
    },
    "reset-search": () => {
      searchInput.value = "";
      category = "all";
      document.querySelector('[data-category="all"]').click();
    },
    "all-history": () => openCollection("history"),
    "open-history": () => openCollection("history"),
    "view-records": () => openCollection("history"),
    "open-favorites": () => openCollection("favorites"),
    "my-uploads": () => openCollection("uploads"),
    "saved-items": () => openCollection("favorites"),
    "camera-toggle": () =>
      mediaStream && mediaOwner === "ai" ? stopMedia() : startMedia("ai"),
    "flip-camera": () => {
      facingMode = facingMode === "environment" ? "user" : "environment";
      if (mediaStream && mediaOwner === "ai") startMedia("ai");
      else toast("摄像头方向已切换，开启相机后生效");
    },
    "freeze-button": freezeFrame,
    "realtime-call-toggle": () => {
      if (!unlockAiIfNeeded()) window.NuviaRealtime?.toggle({ withCamera: true });
    },
    "mic-button": () => {
      if (unlockAiIfNeeded()) return;
      if (window.NuviaRealtime?.isActive()) {
        window.NuviaRealtime.stop(false);
        return;
      }
      if (window.NuviaRealtime?.canUseRealtime()) {
        window.NuviaRealtime.start({ withCamera: false });
        return;
      }
      voiceInput();
    },
    "type-question": openQuestion,
    "composer-button": openQuestion,
    "upload-ai": () => document.querySelector("#photo-upload").click(),
    "scan-upload": () => document.querySelector("#photo-upload").click(),
    "scan-capture": () => {
      const url = capture(document.querySelector("#scan-video"));
      if (url) imagePreview(url, "配料表已定格");
    },
    "try-product": () => showProduct("milk"),
  };
  if (actions[button.id]) actions[button.id]();
});

document.addEventListener("submit", (event) => {
  if (
    !["search-form", "question-form", "manual-form"].includes(event.target.id)
  )
    return;
  event.preventDefault();
  if (event.target.id === "search-form") {
    if (foodCatalog.key(searchInput.value.trim())) {
      window.NuviaIntegration.barcodeLookup(searchInput.value.trim());
    } else renderProducts();
    searchInput.blur();
  }
  if (event.target.id === "question-form") {
    const question = document.querySelector("#question-input").value.trim();
    if (!question) return;
    sheetDialog.close();
    demoAnswer(question);
  }
  if (event.target.id === "manual-form") {
    const content = document.querySelector("#manual-input").value.trim();
    if (!content) return;
    window.NuviaIntegration.analyzeManual(content);
  }
});

searchInput.addEventListener("input", renderProducts);
document.addEventListener(
  "error",
  (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.photoFallback)
      return;
    image.src = image.dataset.photoFallback;
    image.alt = "该商品暂无可用包装图";
    delete image.dataset.photoFallback;
  },
  true,
);
document.querySelector("#photo-upload").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    toast("请选择一张图片");
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    toast("请使用小于 20 MB 的图片");
    event.target.value = "";
    return;
  }
  if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
  uploadedUrl = URL.createObjectURL(file);
  imagePreview(uploadedUrl, "图片已准备好");
  event.target.value = "";
});
sheetDialog.addEventListener("close", () => {
  if (mediaOwner === "scan") stopMedia();
});
[sheetDialog, detailDialog].forEach((dialog) =>
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      dialog.close();
  }),
);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    window.NuviaRealtime?.stop(true);
    stopMedia();
    if (recognition) recognition.abort();
  }
});
window.addEventListener("pagehide", () => {
  window.NuviaRealtime?.stop(true);
  stopMedia();
});
window.addEventListener("hashchange", () => goPage(location.hash.slice(1)));
resetAiCamera();
renderProducts();
renderProfile();
goPage(
  ["home", "ai", "profile"].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "home",
);
