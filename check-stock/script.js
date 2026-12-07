// Check Stock page: module script. Renders the stock check form, results and
// basket, and exports the page object the assistant's site actions call.
//
// The data lives in stock-data.js (no DOM there); this file owns the DOM.
// The page keeps working if the assistant fails to load.
import { KNOWN, POPULAR, checkStockData, esc, fmtCompact, fmtPct, fmtUSD, isAddress, shortAddr } from "./stock-data.js";

var $ = function (id) { return document.getElementById(id); };

/* ---------- main check ---------- */
var lastResult = null;
function setStatus(msg, isError) {
  var el = $("status");
  el.textContent = msg;
  el.className = "status" + (isError ? " error" : "");
  el.classList.remove("hidden");
}
function checkItem(kind, title, body) {
  var mark = kind === "good" ? "✓" : kind === "bad" ? "✕" : "!";
  return '<div class="check"><div class="dot ' + kind + '">' + mark + '</div><div><b>' +
    esc(title) + '</b><p>' + esc(body) + '</p></div></div>';
}

/**
 * Check one Base token contract address: validate, fetch, render, and return
 * the result JSON. The page's own button and chips call this, and so does the
 * assistant.
 *
 * :param address: The Base contract address to check.
 * :param options: Optional {fetchImpl} replacing fetch (tests).
 * :return: A promise of the check result JSON (see stock-data.js).
 */
async function checkStock(address, options) {
  options = options || {};
  address = (address || "").trim();
  var btn = $("check-btn");
  btn.disabled = true;
  if (!isAddress(address)) {
    setStatus("That does not look like a Base contract address. It must start with 0x and be 42 characters long.", true);
    btn.disabled = false;
    return { ok: false, reason: "invalid-address", detail: "That does not look like a Base contract address. It must start with 0x and be 42 characters long.", sources: [] };
  }
  setStatus("Checking " + shortAddr(address) + " on Base…");
  $("result").classList.add("hidden");
  var result;
  try {
    result = await checkStockData(address, { fetchImpl: options.fetchImpl });
  } catch (e) {
    btn.disabled = false;
    setStatus("Something went wrong while checking: " + (e && e.message ? e.message : e) + ". Please try again.", true);
    return { ok: false, reason: "could-not-load", detail: String((e && e.message) || e), sources: [] };
  }
  btn.disabled = false;
  lastResult = result;
  render(result);
  return result;
}

/**
 * Render a check result into the page, exactly as the check button does.
 *
 * :param result: The result JSON from checkStockData.
 */
function render(result) {
  var address = result.address;
  var chgClass = result.chg24 == null || isNaN(result.chg24) ? "flat" : result.chg24 >= 0 ? "up" : "down";
  var supplyTxt = result.supply != null ? result.supply.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—";
  var known = result.issuer ? { ticker: result.symbol, company: result.company, issuer: result.issuer, kind: result.kind } : null;

  var html = "";
  html += '<div class="verdict ' + result.verdict + '">' + esc(result.verdictText) + '</div>';
  html += '<div class="price-hero">' +
    (result.image ? '<img src="' + esc(result.image) + '" alt="" />' : "") +
    '<div><h2>' + esc(result.name) + ' <span class="sub">' + esc(result.symbol) + '</span></h2>' +
    '<div class="sub">' + (known ? esc(known.company) + " · " + esc(known.issuer) + " " + esc(known.kind) : "Base token") +
    ' · <span class="addr">' + esc(address) + '</span></div></div></div>';
  html += '<div style="display:flex;gap:12px;align-items:baseline;flex-wrap:wrap;margin-top:14px">' +
    '<span class="price-big">' + (result.price != null ? fmtUSD(result.price) : "Price unavailable") + '</span>' +
    '<span class="chg ' + chgClass + '">' + fmtPct(result.chg24) + ' (24h)</span></div>';
  html += '<div class="grid">' +
    '<div class="stat"><div class="k">Market cap / FDV</div><div class="v">' + fmtCompact(result.mcap) + '</div></div>' +
    '<div class="stat"><div class="k">24h volume</div><div class="v">' + fmtCompact(result.vol24) + '</div></div>' +
    '<div class="stat"><div class="k">Liquidity' + (result.topDex ? ' (' + esc(result.topDex) + ')' : '') + '</div><div class="v">' + fmtCompact(result.liquidity) + '</div></div>' +
    '<div class="stat"><div class="k">24h trades</div><div class="v">' + (result.txns24 != null ? result.txns24.toLocaleString("en-US") : "—") + '</div></div>' +
    '<div class="stat"><div class="k">Total supply</div><div class="v">' + supplyTxt + '</div></div>' +
    '<div class="stat"><div class="k">Holders (GoPlus)</div><div class="v">' + (result.holders != null ? result.holders.toLocaleString("en-US") : "—") + '</div></div>' +
    '</div>';
  html += '<h3>Safety &amp; issuer checks</h3>' + result.checks.map(function (c) { return checkItem(c.kind, c.title, c.desc); }).join("");
  html += '<div class="links">' + result.links.map(function (l) {
    return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.title) + ' ↗</a>';
  }).join("") + '</div>';

  var res = $("result");
  res.innerHTML = html;
  var row = document.createElement("div");
  row.className = "row";
  row.setAttribute("style", "margin-top:16px");
  var addBtn = document.createElement("button");
  addBtn.className = "btn";
  addBtn.type = "button";
  addBtn.textContent = "+ Add to my basket";
  addBtn.addEventListener("click", function () { addToBasket(address, 1); });
  var hint = document.createElement("span");
  hint.className = "hint";
  hint.setAttribute("style", "align-self:center");
  hint.textContent = "Track this stock with others in your basket below.";
  row.append(addBtn, hint);
  res.appendChild(row);
  var note = document.createElement("p");
  note.className = "hint";
  note.textContent = "Data sources: " +
    (sourceOk(result, "DexScreener") ? "DexScreener" : "DexScreener unavailable") + " · " +
    (sourceOk(result, "CoinGecko") ? "CoinGecko" : "CoinGecko unavailable") + " · " +
    (sourceOk(result, "GoPlus") ? "GoPlus" : "GoPlus unavailable") + " · Base public RPC. " +
    "Prices are from public markets and can be a little different from the real share price. Not financial advice — DYOR.";
  res.appendChild(note);

  res.classList.remove("hidden");
  $("status").classList.add("hidden");
}
function sourceOk(result, name) {
  return result.sources.some(function (s) { return s.source === name && s.status === "ok"; });
}

/* ---------- basket ---------- */
var BASKET_KEY = "checkstock_basket_v1";
function loadBasket() {
  try {
    var raw = localStorage.getItem(BASKET_KEY);
    var arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(function (x) { return x && isAddress(x.address); }) : [];
  } catch (e) { return []; }
}
function saveBasket(b) { try { localStorage.setItem(BASKET_KEY, JSON.stringify(b)); } catch (e) {} }
function readHashBasket() {
  if (typeof location === "undefined") return null;
  var m = (location.hash || "").match(/#basket=([^&]+)/);
  if (!m) return null;
  var out = [];
  m[1].split(",").forEach(function (part) {
    var kv = part.split(":");
    if (kv[0] && isAddress(kv[0])) out.push({ address: kv[0], amount: parseFloat(kv[1]) || 1 });
  });
  return out;
}
function basketLabel(address) {
  var k = KNOWN[address.toLowerCase()];
  return k ? k.ticker + " — " + k.company : shortAddr(address);
}
/**
 * Read the visitor's basket as plain JSON.
 *
 * :return: {count, items: [{address, amount, label}]}.
 */
function getBasket() {
  var b = loadBasket();
  return {
    count: b.length,
    items: b.map(function (x) { return { address: x.address, amount: x.amount, label: basketLabel(x.address) }; }),
  };
}
/**
 * Add a stock to the visitor's basket (saved only in their browser).
 * The page's own Add button calls this, and so does the assistant, only when
 * the visitor asks.
 *
 * :param address: The Base contract address to add.
 * :param amount: How many to track (default 1).
 * :param options: Optional {fetchImpl} replacing fetch for the price refresh (tests).
 * :return: {ok: true, basket} or {ok: false, reason}.
 */
function addToBasket(address, amount, options) {
  options = options || {};
  if (!isAddress(address)) {
    return { ok: false, reason: "invalid-address", detail: "That does not look like a Base contract address." };
  }
  var b = loadBasket();
  if (b.some(function (x) { return x.address.toLowerCase() === address.toLowerCase(); })) {
    $("basket-note").textContent = "Already in your basket.";
    renderBasket(false, options.fetchImpl);
    return { ok: false, reason: "already-in-basket", detail: "That stock is already in your basket." };
  }
  b.push({ address: address, amount: amount || 1 });
  saveBasket(b);
  $("basket-note").textContent = "Added to your basket.";
  renderBasket(true, options.fetchImpl);
  return { ok: true, basket: getBasket() };
}
function renderBasket(refresh, fetchImpl) {
  var b = loadBasket();
  var list = $("basket-list"), totalEl = $("basket-total");
  list.replaceChildren();
  if (!b.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Your basket is empty. Check a stock above, then tap “Add to basket”.";
    list.appendChild(empty);
    totalEl.classList.add("hidden");
    return;
  }
  var priceEls = {};
  b.forEach(function (item, i) {
    var row = document.createElement("div");
    row.className = "basket-item";
    var main = document.createElement("div");
    main.setAttribute("style", "flex:1;min-width:160px");
    var name = document.createElement("div");
    name.className = "name";
    name.textContent = basketLabel(item.address);
    var meta = document.createElement("div");
    meta.className = "meta addr";
    meta.textContent = item.address;
    var priceLine = document.createElement("div");
    priceLine.className = "meta price-line";
    priceLine.textContent = "Loading price…";
    priceEls[item.address.toLowerCase()] = priceLine;
    main.append(name, meta, priceLine);
    var label = document.createElement("label");
    label.className = "meta";
    label.textContent = "Amount ";
    var inp = document.createElement("input");
    inp.type = "number";
    inp.min = "0";
    inp.step = "any";
    inp.value = String(item.amount);
    inp.addEventListener("change", function () {
      var bb = loadBasket();
      var v = parseFloat(inp.value);
      bb[i].amount = (isNaN(v) || v < 0) ? 0 : v;
      saveBasket(bb);
      renderBasket(true, fetchImpl);
    });
    label.appendChild(inp);
    var removeBtn = document.createElement("button");
    removeBtn.className = "btn ghost small";
    removeBtn.type = "button";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", function () {
      var bb = loadBasket();
      bb.splice(i, 1);
      saveBasket(bb);
      renderBasket(true, fetchImpl);
    });
    row.append(main, label, removeBtn);
    list.appendChild(row);
  });
  totalEl.classList.remove("hidden");
  $("basket-value").textContent = "Loading…";
  if (refresh !== false) refreshBasketPrices(fetchImpl, priceEls);
}
function refreshBasketPrices(fetchImpl, priceEls) {
  var b = loadBasket();
  if (!b.length) return;
  var fetchFn = fetchImpl || globalThis.fetch;
  var addrs = b.map(function (x) { return x.address; }).join(",");
  fetchFn("https://api.dexscreener.com/tokens/v1/base/" + addrs, {}).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }).then(function (pairs) {
    var byAddr = {};
    (Array.isArray(pairs) ? pairs : []).forEach(function (p) {
      var a = (p.baseToken.address || "").toLowerCase();
      var liq = (p.liquidity && p.liquidity.usd) || 0;
      if (!byAddr[a] || liq > ((byAddr[a].liquidity && byAddr[a].liquidity.usd) || 0)) byAddr[a] = p;
    });
    var total = 0, prevTotal = 0, havePrice = 0;
    b.forEach(function (item) {
      var p = byAddr[item.address.toLowerCase()];
      var el = priceEls ? priceEls[item.address.toLowerCase()] : null;
      if (p && p.priceUsd) {
        var price = Number(p.priceUsd), chg = Number(p.priceChange && p.priceChange.h24);
        var val = price * (item.amount || 0);
        total += val;
        if (!isNaN(chg)) prevTotal += val / (1 + chg / 100);
        havePrice++;
        if (el) el.textContent = fmtUSD(price) + " each · " + fmtPct(chg) + " (24h) · value " + fmtUSD(val);
      } else if (el) {
        el.textContent = "No DEX price on Base — check the token page for issuer pricing.";
      }
    });
    var tv = $("basket-value");
    if (tv) {
      if (!havePrice) { tv.textContent = "No DEX prices found"; }
      else {
        var chgAll = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null;
        tv.textContent = fmtUSD(total) + (chgAll == null ? "" : " (" + fmtPct(chgAll) + " 24h)");
      }
    }
    $("basket-note").textContent = "Prices from DexScreener (Base). Tokens with no DEX pool show no price — their value comes from the issuer, not the open market.";
  }).catch(function () {
    var tv = $("basket-value");
    if (tv) tv.textContent = "Price refresh failed — try again.";
  });
}

/* ---------- popular chips + events ---------- */
function renderChips() {
  var wrap = $("popular-chips");
  wrap.replaceChildren();
  POPULAR.forEach(function (a) {
    var k = KNOWN[a.toLowerCase()];
    var btn = document.createElement("button");
    btn.className = "chip";
    btn.type = "button";
    btn.setAttribute("data-addr", a);
    btn.textContent = (k ? k.ticker : shortAddr(a)) + (k ? " " + k.company : "");
    btn.addEventListener("click", function () {
      $("address").value = a;
      checkStock(a);
      var res = $("result");
      if (res.scrollIntoView) res.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    wrap.appendChild(btn);
  });
}
$("check-btn").addEventListener("click", function () { checkStock($("address").value); });
$("address").addEventListener("keydown", function (e) { if (e.key === "Enter") checkStock($("address").value); });
$("basket-refresh").addEventListener("click", function () { renderBasket(true); });
$("basket-clear").addEventListener("click", function () {
  saveBasket([]);
  $("basket-note").textContent = "Basket cleared.";
  renderBasket(false);
});
$("basket-share").addEventListener("click", function () {
  var b = loadBasket();
  if (!b.length) { $("basket-note").textContent = "Your basket is empty — nothing to share yet."; return; }
  var hash = "#basket=" + b.map(function (x) { return x.address + ":" + x.amount; }).join(",");
  var url = (typeof location !== "undefined" ? location.href.split("#")[0] : "") + hash;
  var done = function () { $("basket-note").textContent = "Share link copied: " + url; };
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done, function () { $("basket-note").textContent = "Copy this link: " + url; });
  } else { $("basket-note").textContent = "Copy this link: " + url; }
});

/**
 * Read the page's facts and current state as plain JSON. Fresh copy each call.
 *
 * :return: The page state as plain JSON data.
 */
function getState() {
  return {
    site: {
      name: "Check Stock",
      purpose: "Check any tokenized stock on Base before you trust it: live price, liquidity, holders and safety checks — in plain words.",
      howItWorks: [
        $("how-1").textContent,
        $("how-2").textContent,
        $("how-3").textContent,
      ],
      popular: POPULAR.map(function (a) {
        var k = KNOWN[a.toLowerCase()];
        return { ticker: k.ticker, company: k.company, address: a };
      }),
      links: [
        { title: "CoinGecko", url: "https://www.coingecko.com" },
        { title: "DexScreener", url: "https://dexscreener.com" },
        { title: "GoPlus", url: "https://gopluslabs.io" },
        { title: "BaseScan", url: "https://basescan.org" },
        { title: "Stocks On Chain", url: "https://stocksonchain.io" },
      ],
    },
    basket: getBasket(),
    lastCheck: lastResult ? JSON.parse(JSON.stringify(lastResult)) : null,
  };
}

/* ---------- init ---------- */
renderChips();
var fromHash = readHashBasket();
if (fromHash && fromHash.length) { saveBasket(fromHash); }
renderBasket(true);
/* Deep link: ?check=0x… auto-runs a check (also used for shared links). */
try {
  if (typeof location !== "undefined") {
    var q = new URLSearchParams(location.search).get("check");
    if (q && isAddress(q.trim())) {
      $("address").value = q.trim();
      checkStock(q.trim());
    }
  }
} catch (e) {}

/**
 * The page object the assistant's actions call. One object, shared by the page
 * and the actions module (same module URL), so both see the same state.
 */
export class App {
  static page = {
    getState: getState,
    checkStock: checkStock,
    addToBasket: addToBasket,
    getBasket: getBasket,
  };
}
