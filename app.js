"use strict";
const $ = (id) => document.getElementById(id);
const CART_KEY = "jankofamily-cart-2";
const money = (cents) => "S$" + (cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2 });
const natural = (a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

let cards = [];
let stockByTab = new Map(); // tab name -> its cards
let failed = []; // tabs that have not loaded
let loaded = false;
let loading = null;
let cart = readCart(); // { cardId: quantity }

/* ---------- Reading the Google Sheet ---------- */

function parseCsv(text) {
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}

// Turns what is typed in the IMAGE column into an address the browser can show.
// Accepts a web link to a picture, a share link (Google Drive, Dropbox, Imgur, GitHub), or a file name in images/.
function imageUrl(value) {
  // Copied formulas and quoted links: keep only the link inside
  value = value.trim().replace(/^=?\s*IMAGE\(\s*"([^"]+)".*$/is, "$1").replace(/^["'<]+|["'>]+$/g, "").trim();
  if (!value) return "";
  if (/^(www\.|drive\.google\.com|docs\.google\.com|(i\.)?imgur\.com)/i.test(value)) value = "https://" + value;
  if (!/^https?:\/\//i.test(value))
    return "images/" + value.replace(/^\/?images\//, "").split("/").map(encodeURIComponent).join("/");

  let url;
  try { url = new URL(value); } catch { return ""; }
  url.protocol = "https:"; // browsers block http pictures on a secure site
  const host = url.hostname.replace(/^www\./, "");
  if (host === "drive.google.com" || host === "docs.google.com" || host === "drive.usercontent.google.com") {
    const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get("id");
    return id ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w800` : "";
  }
  if (host === "dropbox.com") { url.searchParams.delete("dl"); url.searchParams.set("raw", "1"); }
  if (host === "imgur.com" && /^\/\w+$/.test(url.pathname)) return `https://i.imgur.com${url.pathname}.jpg`;
  if (host === "github.com" && url.pathname.includes("/blob/")) url.searchParams.set("raw", "true");
  // A link copied from a Google Images result holds the real picture address inside it
  if (/^google\./.test(host) && url.searchParams.get("imgurl")) return imageUrl(url.searchParams.get("imgurl"));
  return url.href;
}

function toCards(rows, lang) {
  const head = rows[0].map((h) => h.replace(/^\uFEFF/, "").trim().toUpperCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const at = {
    name: col("ITEM", "PRODUCT NAME", "NAME", "CARD NAME"),
    set: col("SET", "CATEGORY"),
    rarity: col("CARD RARITY", "RARITY"),
    number: col("CARD NUMBER", "NUMBER", "CARD NO"),
    stock: col("STOCK COUNT", "STOCK", "QTY", "QUANTITY"),
    price: col("PRICING", "PRICE"),
    image: col("IMAGE", "PHOTO", "PICTURE"),
  };
  if (at.name < 0 || at.stock < 0 || at.price < 0) throw new Error(`The ${lang} tab is missing a needed column`);

  const byId = new Map();
  rows.slice(1).forEach((row, i) => {
    const get = (key) => (at[key] < 0 ? "" : (row[at[key]] || "").trim());
    const name = get("name");
    if (!name) return;
    const price = Math.round(parseFloat(get("price").replace(/[^\d.]/g, "")) * 100);
    const stock = Math.floor(Number(get("stock").replace(/,/g, "")));
    if (!(price > 0)) { console.warn(`${lang} row ${i + 2} (${name}) has no price, so it is hidden.`); return; }
    if (!(stock > 0)) return; // sold out
    const set = get("set") || "Other cards";
    const rarity = get("rarity"), number = get("number");
    const same = [lang, set, rarity, number, name].join("|").toLowerCase();
    let id = same;
    // Same card listed twice at another price, for example another condition
    if (byId.has(id)) id += "|" + price;
    if (byId.has(id)) { byId.get(id).stock += stock; return; }
    byId.set(id, { id, same, lang, name, set, rarity, number, stock, price, image: imageUrl(get("image")) });
  });
  return [...byId.values()];
}

// config.js may hold the plain ID and tab number, or the whole link copied from Google Sheets
const sheetId = String(SHOP.sheetId).match(/\/d\/([\w-]+)/)?.[1] || String(SHOP.sheetId).trim();
const tabNumber = (gid) => String(gid).match(/gid=(\d+)/)?.[1] || String(gid).trim();

async function fetchTab(tab) {
  const gid = tabNumber(tab.gid);
  // Without a proper number Google sends the first tab, which would show the wrong language
  if (!/^\d+$/.test(gid)) throw new Error(`Check the gid for ${tab.name} in config.js`);
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`,
    { cache: "no-store", credentials: "omit" });
  if (!res.ok) throw new Error(`The ${tab.name} tab answered ${res.status}`);
  return toCards(parseCsv(await res.text()), tab.name);
}

// Reads the chosen language's tab, or every tab when All is chosen.
// Each tab loads on its own, so one broken tab does not hide the others.
function load(lang = "") {
  if (loading) return loading;
  const tabs = SHOP.tabs.filter((t) => !lang || t.name === lang);
  loading = Promise.allSettled(tabs.map(fetchTab)).then((results) => {
    const before = JSON.stringify([cards, failed]);
    results.forEach((r, i) => {
      if (r.status === "fulfilled") stockByTab.set(tabs[i].name, r.value);
      else console.error(r.reason);
    });
    failed = SHOP.tabs.map((t) => t.name).filter((name) => !stockByTab.has(name));
    const first = !loaded;
    loaded = stockByTab.size > 0;
    cards = SHOP.tabs.flatMap((t) => stockByTab.get(t.name) || []);
    // Redraw only when the sheet changed, so the page does not flicker
    if (!first && before === JSON.stringify([cards, failed])) return;
    fillFilters();
    if (loaded) matchCartToStock();
    render();
  }).finally(() => { loading = null; });
  return loading;
}

/* ---------- Card list ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(className, text, onClick, label) {
  const b = el("button", className, text);
  b.type = "button";
  if (label) b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}

const chosenLang = () => $("langs").querySelector("input:checked").value;

function fillLanguages() {
  for (const [label, value] of [["All", ""], ...SHOP.tabs.map((t) => [t.name, t.name])]) {
    const wrap = el("label"), input = el("input");
    input.type = "radio";
    input.name = "lang";
    input.value = value;
    input.checked = value === "";
    wrap.append(input, el("span", "", label));
    $("langs").append(wrap);
  }
}

function fillSelect(select, allLabel, values) {
  const chosen = select.value;
  const list = [...new Set(values)].filter(Boolean);
  select.replaceChildren(new Option(allLabel, ""), ...list.map((v) => new Option(v, v)));
  select.value = list.includes(chosen) ? chosen : "";
}

// Search suggestions and sets come from the chosen language. Rarities come from the chosen language and set.
function fillFilters() {
  const inLang = cards.filter((c) => !chosenLang() || c.lang === chosenLang());
  $("qLabel").textContent = `Search ${chosenLang() ? chosenLang() + " cards" : "all languages"} by item, set or number`;
  const names = [...new Set(inLang.map((c) => c.name))].sort(natural);
  const sets = [...new Set(inLang.map((c) => c.set))];
  $("qList").replaceChildren(...[...sets, ...names].map((v) => new Option("", v)));
  fillSelect($("set"), "All sets", inLang.map((c) => c.set));
  const set = $("set").value;
  fillSelect($("rarity"), "All rarities", inLang.filter((c) => !set || c.set === set).map((c) => c.rarity));
}

const wide = matchMedia("(min-width:1080px)");
const medium = matchMedia("(min-width:700px)");
const columns = () => (wide.matches ? 6 : medium.matches ? 4 : 2);

const compare = {
  number: (a, b) => natural(a.number, b.number) || natural(a.name, b.name),
  price: (a, b) => a.price - b.price,
  name: (a, b) => natural(a.name, b.name),
};

function render() {
  const words = $("q").value.toLowerCase().split(/\s+/).filter(Boolean);
  const lang = chosenLang(), set = $("set").value, rarity = $("rarity").value;
  const [key, direction] = $("sort").value.split("-");
  const found = cards.filter((c) => {
    const text = `${c.name} ${c.number} ${c.set} ${c.rarity}`.toLowerCase();
    return (!lang || c.lang === lang) && (!set || c.set === set) && (!rarity || c.rarity === rarity)
      && words.every((w) => text.includes(w));
  });
  found.sort((a, b) => compare[key](a, b) * (direction === "down" ? -1 : 1));

  // Card number order keeps each set in its own binder. Price and name order mix the sets.
  const bySet = key === "number";
  const groups = new Map();
  if (bySet) {
    for (const c of cards) groups.set(c.lang + "|" + c.set, { title: c.set, lang: c.lang, list: [] });
    for (const c of found) groups.get(c.lang + "|" + c.set).list.push(c);
  } else groups.set("all", { title: set || "All sets", lang: lang || "All languages", list: found });

  showStatus(found.length, failed.filter((name) => !lang || name === lang));

  $("stock").replaceChildren(...[...groups.values()].filter((g) => g.list.length).map(({ title, lang: groupLang, list }) => {
    const section = el("section", "set");
    const head = el("div", "set-head");
    head.append(el("h2", "", title), el("p", "", `${groupLang}, ${list.length} ${list.length === 1 ? "card" : "cards"}`));
    const binder = el("ul", "binder");
    list.forEach((c) => binder.append(pocket(c, !bySet)));
    const gaps = (columns() - (list.length % columns())) % columns();
    for (let i = 0; i < gaps; i++) {
      const gap = el("li", "pocket vacant");
      gap.setAttribute("aria-hidden", "true");
      binder.append(gap);
    }
    section.append(head, binder);
    return section;
  }));
}

function showStatus(count, missing) {
  const lang = chosenLang();
  let text;
  if (count) text = `${count} ${count === 1 ? "card" : "different cards"} in stock.`;
  else if (missing.length) text = "";
  else if (cards.some((c) => !lang || c.lang === lang)) text = "No cards match. Try a shorter search, or choose All sets and All rarities.";
  else text = lang ? `No ${lang} cards in stock right now. Check back soon.` : "Everything is sold out right now. Check back soon.";
  if (missing.length) text += ` ${missing.join(", ")} cards didn't load. Check your connection and try again.`;
  $("status").textContent = text.trim();
  if (missing.length) $("status").append(button("plain", "Try again", () => { $("status").textContent = "Loading cards…"; load(); }));
}

const describe = (c, withSet = true) =>
  [withSet && c.lang, withSet && c.set, c.rarity, c.number].filter(Boolean).join(", ");

function pocket(c, showSet) {
  const li = el("li", "pocket");
  let face;
  if (c.image) {
    face = button("face", "", () => {
      $("zoomImg").src = c.image;
      $("zoomImg").alt = c.name;
      $("zoom").showModal();
    }, `Enlarge photo of ${c.name}`);
    const img = el("img");
    img.loading = "lazy";
    img.alt = "";
    img.referrerPolicy = "no-referrer"; // some picture sites refuse links that name another website
    img.onerror = () => face.replaceWith(el("div", "face", "No photo yet"));
    img.src = c.image;
    face.append(img);
  } else face = el("div", "face", "No photo yet");

  const details = describe(c, showSet);
  li.append(face, el("h3", "", c.name));
  if (details) li.append(el("p", "meta", details));
  const buy = el("div", "buy");
  const price = el("p", "price");
  price.append(el("strong", "", money(c.price)), el("span", "", `${c.stock} left`));
  const control = el("div");
  control.dataset.card = c.id;
  drawControl(control, c);
  buy.append(price, control);
  li.append(buy);
  return li;
}

// The most of one card a customer can order: same language, set, rarity, number and name.
const LIMIT = SHOP.limitPerOrder ?? 2; // 0 means no limit
const inOrder = (c) => cards.reduce((sum, x) => sum + (x.same === c.same ? cart[x.id] || 0 : 0), 0);
const atLimit = (c) => LIMIT > 0 && inOrder(c) >= LIMIT;

function showLimit() {
  $("limitText").textContent = `You can only add ${LIMIT} of this card per order.`;
  $("limit").showModal();
}

function drawControl(box, c) {
  box.replaceChildren(cart[c.id]
    ? stepper(c)
    : button("gold", "Add to cart", () => setQty(c, 1), `Add ${c.name} ${c.number} to cart`));
}

function stepper(c) {
  const box = el("div", "step");
  const less = button("", "−", () => setQty(c, cart[c.id] - 1), `Remove one ${c.name}`);
  const more = button("", "+", () => setQty(c, cart[c.id] + 1), `Add one more ${c.name}`);
  less.dataset.act = "less";
  more.dataset.act = "more";
  // At the order limit the button still works, so it can explain why no more can be added
  more.disabled = cart[c.id] >= c.stock && !atLimit(c);
  box.append(less, el("span", "", String(cart[c.id])), more);
  return box;
}

/* ---------- Cart ---------- */

function readCart() {
  const clean = Object.create(null);
  try {
    for (const [id, n] of Object.entries(JSON.parse(localStorage.getItem(CART_KEY)) || {}))
      if (Number.isInteger(n) && n > 0) clean[id] = n;
  } catch { /* storage blocked or damaged: start empty */ }
  return clean;
}
function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* cart lasts for this visit only */ }
}

function setQty(c, qty) {
  if (qty > (cart[c.id] || 0) && atLimit(c)) { showLimit(); return; }
  const active = document.activeElement;
  const area = active?.closest("#cart") ? $("cartLines") : $("stock");
  const act = active?.dataset.act;
  qty = Math.min(qty, c.stock);
  if (qty > 0) cart[c.id] = qty; else delete cart[c.id];
  saveCart();
  $("cartNotice").hidden = true;
  document.querySelectorAll("#stock [data-card]").forEach((box) => { if (box.dataset.card === c.id) drawControl(box, c); });
  drawCart();
  // Keep keyboard focus on the control that was just used
  const box = [...area.querySelectorAll("[data-card]")].find((b) => b.dataset.card === c.id);
  const next = box?.querySelector(`[data-act="${act || "more"}"]:not(:disabled)`) || box?.querySelector("button:not(:disabled)");
  (next || (area === $("cartLines") ? $("cartClose") : null))?.focus();
}

// Someone may have bought a card since it was added.
function matchCartToStock() {
  const changes = [];
  for (const id of Object.keys(cart)) {
    const [lang, , , , name] = id.split("|");
    if (failed.some((f) => f.toLowerCase() === lang)) continue; // that tab has not loaded, so keep the card
    const c = cards.find((x) => x.id === id);
    if (!c) { changes.push(`${(name || "A card").toUpperCase()} is no longer available and was removed.`); delete cart[id]; }
    else if (cart[id] > c.stock) { changes.push(`Only ${c.stock} of ${c.name} left, so your quantity was lowered.`); cart[id] = c.stock; }
    if (c && LIMIT > 0 && inOrder(c) > LIMIT) {
      changes.push(`${c.name} is limited to ${LIMIT} per order, so your quantity was lowered.`);
      cart[id] = Math.max(0, cart[id] - (inOrder(c) - LIMIT));
      if (!cart[id]) delete cart[id];
    }
  }
  if (changes.length) {
    saveCart();
    $("cartNotice").textContent = changes.join(" ");
    $("cartNotice").hidden = false;
  }
  drawCart();
}

const cartItems = () => cards.filter((c) => cart[c.id]);
const cartTotal = () => cartItems().reduce((sum, c) => sum + c.price * cart[c.id], 0);
const orderTotal = () => cartTotal() + (delivery ? deliveryCents(delivery) : 0);

/* Delivery: the customer must pick one before the send and copy buttons show. */
const DELIVERY = SHOP.delivery ?? [];
let delivery = null;
const deliveryCents = (d) => Math.round(d.price * 100);
const deliveryPrice = (d) => (deliveryCents(d) ? money(deliveryCents(d)) : "Free");

function fillDelivery() {
  for (const d of DELIVERY) {
    const row = el("label"), input = el("input"), text = el("span");
    input.type = "radio";
    input.name = "delivery";
    input.addEventListener("change", () => { delivery = d; drawCart(); });
    text.append(el("b", "", d.name));
    if (d.note) text.append(el("small", "", d.note));
    row.append(input, text, el("span", "fee", deliveryPrice(d)));
    $("delivery").append(row);
  }
  $("delivery").hidden = !DELIVERY.length;
}

function clearDelivery() {
  delivery = null;
  $("delivery").querySelectorAll("input").forEach((i) => { i.checked = false; });
}

let shownOrder = null;

function drawCart() {
  const items = cartItems();
  $("cartCount").textContent = items.reduce((sum, c) => sum + cart[c.id], 0);
  $("cartLines").replaceChildren(...items.map((c) => {
    const li = el("li");
    const what = el("div");
    what.append(el("h3", "", c.name), el("p", "meta", describe(c)));
    const box = el("div");
    box.dataset.card = c.id;
    box.append(stepper(c));
    li.append(what, el("strong", "", money(c.price * cart[c.id])), box);
    return li;
  }));
  $("cartEmpty").hidden = items.length > 0;
  $("cartFoot").hidden = items.length === 0;
  if (!items.length) clearDelivery();
  const waiting = DELIVERY.length > 0 && !delivery;
  $("chooseHint").hidden = !waiting;
  $("sendBox").hidden = waiting;
  $("cardsRow").hidden = $("deliveryRow").hidden = !delivery;
  $("cardsSum").textContent = money(cartTotal());
  $("deliveryName").textContent = delivery?.name || "";
  $("deliverySum").textContent = delivery ? deliveryPrice(delivery) : "";
  $("totalName").textContent = waiting ? "Cards total" : "Total";
  $("total").textContent = money(orderTotal());
  // Coming back from Telegram refreshes the stock. Keep the copy message unless the order changed.
  const text = orderText();
  if (text !== shownOrder) {
    shownOrder = text;
    $("orderText").hidden = true;
    $("copyMsg").textContent = START_HINT;
  }
}

function orderText() {
  const lines = cartItems().map((c) =>
    `${cart[c.id]} x ${c.name} (${describe(c)}) ${money(c.price * cart[c.id])}`);
  const how = delivery
    ? [`Cards: ${money(cartTotal())}`, `Delivery: ${delivery.name}${delivery.note ? ` (${delivery.note})` : ""}, ${deliveryPrice(delivery)}`]
    : [];
  return [`${SHOP.name} order`, "", ...lines, "", ...how, `Total: ${money(orderTotal())}`].join("\n");
}

// A username link can open with the order already typed. A group invite link cannot.
const telegramUser = /^https:\/\/t\.me\/[A-Za-z]\w+\/?$/.test(SHOP.telegram);
const START_HINT = !SHOP.telegram ? "Copy your order, then paste it to us in chat."
  : telegramUser ? "Telegram opens with your order typed in. Press send there."
  : "This copies your order and opens Telegram. Paste it in the chat and send.";

// Copies straight away, so the order is ready before Telegram opens.
function copyOrder() {
  const box = $("orderText"), back = document.activeElement;
  box.value = orderText();
  box.hidden = false;
  box.focus({ preventScroll: true });
  box.setSelectionRange(0, box.value.length);
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { /* shown as text below */ }
  if (copied) { box.hidden = true; back?.focus({ preventScroll: true }); }
  $("copyMsg").textContent = copied
    ? "Order copied. Paste it in our chat and send."
    : "Your browser blocked copying. Select the text below, copy it and send it to us.";
}

/* ---------- Start ---------- */

if (SHOP.logo) {
  const logo = el("img");
  logo.src = SHOP.logo;
  logo.alt = SHOP.name;
  $("brand").replaceChildren(logo);
}
if (/^https:\/\//.test(SHOP.telegram)) {
  $("send").href = SHOP.telegram;
  $("send").hidden = false;
}
fillLanguages();
fillDelivery();
$("finder").addEventListener("submit", (e) => e.preventDefault());
$("q").addEventListener("input", render);
for (const id of ["langs", "set", "rarity"]) $(id).addEventListener("change", () => { fillFilters(); render(); });
// Show the chosen language straight away, then read its sheet tab again for the latest stock
$("langs").addEventListener("change", () => load(chosenLang()));
$("sort").addEventListener("change", render);
wide.addEventListener("change", render);
medium.addEventListener("change", render);
$("cartOpen").addEventListener("click", () => { $("cart").showModal(); load(); });
$("cartClose").addEventListener("click", () => $("cart").close());
$("cart").addEventListener("click", (e) => {
  if (e.target === $("cart") && e.clientX < $("cart").getBoundingClientRect().left) $("cart").close();
});
$("cart").addEventListener("close", () => { $("cartNotice").hidden = true; });
$("copy").addEventListener("click", copyOrder);
$("send").addEventListener("click", () => {
  if (telegramUser) $("send").href = `${SHOP.telegram.replace(/\/$/, "")}?text=${encodeURIComponent(orderText())}`;
  copyOrder();
  if (telegramUser && $("orderText").hidden) $("copyMsg").textContent = "Your order is typed in on Telegram. If the chat is empty, paste it there. It is copied too.";
});
$("clear").addEventListener("click", () => { cart = Object.create(null); saveCart(); drawCart(); render(); $("cartClose").focus(); });
$("limitClose").addEventListener("click", () => $("limit").close());
$("zoomClose").addEventListener("click", () => $("zoom").close());
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
load();
