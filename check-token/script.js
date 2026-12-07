// Check Token page: module script. Renders the token check form and results,
// and exports the page object the assistant's site actions call.
//
// The data lives in token-data.js (no DOM there); this file owns the DOM.
// The page keeps working if the assistant fails to load.
import { ADDRESS_RE, EXAMPLES, checkTokenData, esc, fmtCompactUSD, fmtIDR, fmtNum, fmtPct, fmtPrice } from "./token-data.js";

var $ = function (id) { return document.getElementById(id); };
var form = $("cek-form"), input = $("address"), submitBtn = $("submit-btn");
var statusBox = $("status"), resultBox = $("result");
var KEY_STORAGE = "cektoken_coingecko_key";

/* ---------- API key (stored only in the visitor's browser) ---------- */
function getKey() { try { return localStorage.getItem(KEY_STORAGE) || ""; } catch (e) { return ""; } }
function refreshKeyStatus() {
  var k = getKey(), st = $("key-status");
  if (k) { st.textContent = "Key saved in this browser — CoinGecko on-chain data will be loaded when you check a token."; st.className = "key-status on"; }
  else { st.textContent = "No key saved yet. The tool still works without a key."; st.className = "key-status"; }
  $("apikey").value = k;
}
$("key-save").addEventListener("click", function () {
  var v = $("apikey").value.trim();
  try { if (v) localStorage.setItem(KEY_STORAGE, v); else localStorage.removeItem(KEY_STORAGE); } catch (e) {}
  refreshKeyStatus();
});
$("key-clear").addEventListener("click", function () {
  try { localStorage.removeItem(KEY_STORAGE); } catch (e) {}
  refreshKeyStatus();
});
refreshKeyStatus();

/* ---------- Check icons (view only) ---------- */
function ico(kind) {
  var paths = {
    good: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    bad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L2 20h20L12 3z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
    na: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></svg>'
  };
  return '<span class="check-ico ' + kind + '">' + (paths[kind] || paths.na) + "</span>";
}
function checkItem(kind, title, desc) {
  return "<li>" + ico(kind) + '<div><p class="check-title">' + esc(title) + '</p><p class="check-desc">' + esc(desc) + "</p></div></li>";
}
function statItem(label, value, sub) {
  return '<div class="stat"><p class="stat-label">' + esc(label) + '</p><p class="stat-value">' + value + "</p>" +
    (sub ? '<p class="stat-sub">' + sub + "</p>" : "") + "</div>";
}

/* ---------- Status box ---------- */
function setStatus(type, html, retry) {
  statusBox.className = "status-box show " + type;
  statusBox.innerHTML = html;
  if (retry) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-ghost btn-small";
    b.textContent = retry.label;
    b.addEventListener("click", retry.onClick);
    statusBox.appendChild(b);
  }
}
function clearStatus() { statusBox.className = "status-box"; statusBox.innerHTML = ""; }
function statusListHTML(title, intro, lines) {
  return '<p class="status-title">' + esc(title) + "</p>" +
    (intro ? "<p>" + esc(intro) + "</p>" : "") +
    '<ul class="source-list">' + lines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>";
}

/* ---------- Page state ---------- */
var lastResult = null;
var currentAddr = "", runSeq = 0;

/**
 * Check one token address: validate, fetch, render, and return the result JSON.
 * The page's own form and example chips call this, and so does the assistant.
 *
 * :param address: The token mint address to check.
 * :param options: Optional {fetchImpl, sleepFn} replacing fetch and the retry
 *   wait (tests).
 * :return: A promise of the check result JSON (see token-data.js).
 */
async function checkToken(address, options) {
  options = options || {};
  address = (address || "").trim();
  var run = ++runSeq; /* ignore results from an older check still in flight */
  if (!ADDRESS_RE.test(address)) {
    resultBox.classList.remove("show");
    setStatus("error", "That address doesn't look valid. A Solana token address is usually 32–44 letters and numbers. Try copying the token address again.");
    return { ok: false, reason: "invalid-address", detail: "That address doesn't look valid. A Solana token address is usually 32–44 letters and numbers. Try copying the token address again.", sources: [] };
  }
  currentAddr = address;
  submitBtn.disabled = true;
  resultBox.classList.remove("show");

  /* Show automatic retries as they happen, per source. */
  var retryNotes = {};
  function updateLoading() {
    if (run !== runSeq) return;
    var notes = Object.keys(retryNotes).map(function (k) { return retryNotes[k]; });
    setStatus("loading", '<span class="spinner"></span>Checking the token… fetching price, safety, and holder data from the blockchain. Just a moment.' +
      (notes.length ? '<ul class="source-list">' + notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" : ""));
  }
  function onRetry(label, err, delayMs, nextAttempt, maxAttempts) {
    retryNotes[label] = label + ": " + err.reason + " — retrying automatically " +
      (delayMs >= 500 ? "in " + Math.max(1, Math.round(delayMs / 1000)) + "s " : "now ") +
      "(attempt " + nextAttempt + " of " + maxAttempts + ")…";
    updateLoading();
  }
  updateLoading();

  var result = await checkTokenData(address, { key: getKey(), onRetry: onRetry, fetchImpl: options.fetchImpl, sleepFn: options.sleepFn });
  if (run !== runSeq) return result;
  submitBtn.disabled = false;
  lastResult = result;
  render(result);
  return result;
}

/**
 * Render a check result (or a refusal) into the page, exactly as the form does.
 *
 * :param result: The result JSON from checkTokenData.
 */
function render(result) {
  if (!result.ok) {
    resultBox.classList.remove("show");
    var lines = result.sourceLines || [];
    if (result.reason === "not-a-token") {
      /* The blockchain itself answered: this really isn't a token. */
      setStatus("error", statusListHTML(
        "This address wasn't found as a token.",
        "The address may be wrong, or it may be a regular wallet address (not a token/mint address). Please double-check on Solscan. What each source said:",
        lines));
    } else {
      /* No source could confirm the token, and at least one failed or was
         inconclusive — never blame the address for a network/API failure. */
      setStatus("error", statusListHTML(
        "Couldn't load data for this address.",
        "This doesn't mean the address is wrong — the data sources below failed or couldn't confirm it, even after automatic retries for temporary failures like rate limits. What each source said:",
        lines),
        { label: "Try again", onClick: function () { checkToken(result.address || currentAddr); } });
    }
    return;
  }

  var address = result.address;
  /* ---------- Token header ---------- */
  $("t-name").textContent = result.name;
  $("t-sym").textContent = result.symbol ? "$" + result.symbol : "";
  $("t-addr").textContent = address;
  var logo = $("t-logo");
  if (result.image) {
    logo.replaceChildren();
    var img = document.createElement("img");
    img.src = result.image; img.alt = "Logo of " + result.name;
    img.onerror = function () { logo.textContent = (result.symbol || "?").charAt(0); };
    logo.appendChild(img);
  } else { logo.textContent = (result.symbol || "?").charAt(0); }
  $("t-links").innerHTML = result.links.map(function (l) {
    return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.title) + " ↗</a>";
  }).join("");

  /* ---------- Safety score ---------- */
  var verdictEl = $("verdict");
  verdictEl.className = "verdict " + result.verdict;
  $("score-num").textContent = result.score;
  $("verdict-label").textContent = result.verdictText;
  $("verdict-sub").textContent = result.verdictSub;
  var meter = $("meter");
  meter.className = "meter " + result.verdict;
  $("meter-fill").style.width = result.score + "%";
  $("checklist").innerHTML = result.checks.map(function (c) { return checkItem(c.kind, c.title, c.desc); }).join("");

  /* ---------- Market stats ---------- */
  var stats = [];
  stats.push(statItem("Current price", fmtPrice(result.priceUsd), result.priceIdr != null ? "≈ " + fmtIDR(result.priceIdr) : ""));
  var chgHtml = "—";
  if (result.change24h != null) chgHtml = '<span class="' + (result.change24h >= 0 ? "up" : "down") + '">' + (result.change24h >= 0 ? "▲ " : "▼ ") + fmtPct(Math.abs(result.change24h), false) + "</span>";
  stats.push(statItem("24h change", chgHtml, "compared to yesterday's price"));
  stats.push(statItem("Liquidity", fmtCompactUSD(result.liquidityUsd), "funds ready for trading"));
  stats.push(statItem("24h volume", fmtCompactUSD(result.volume24h), "total trading value in a day"));
  stats.push(statItem("Market cap", fmtCompactUSD(result.marketCap), "price × circulating supply"));
  stats.push(statItem("FDV", fmtCompactUSD(result.fdv), "value if all tokens were circulating"));
  if (result.supply != null) stats.push(statItem("Circulating supply", fmtNum(result.supply) + " " + esc(result.symbol), result.decimals != null ? result.decimals + " decimal places" : ""));
  if (result.top1Pct != null) stats.push(statItem("Largest wallet holds", fmtPct(result.top1Pct, false), "of all circulating tokens"));
  if (result.tradingAge) stats.push(statItem("Trading age", result.tradingAge, "since the first pool was created"));
  $("stats").innerHTML = stats.join("");
  $("market-note").textContent = result.marketNote;

  /* ---------- Top holders ---------- */
  var hBox = $("holders");
  if (result.holders && result.holders.length) {
    var rows = result.holders.map(function (h, i) {
      return '<div class="holder-row"><span class="holder-addr">' + (i + 1) + ". " + esc(h.address.length > 12 ? h.address.slice(0, 6) + "…" + h.address.slice(-5) : h.address) + '</span>' +
        '<span class="holder-pct">' + (h.pct != null ? fmtPct(h.pct, false) : "—") + "</span>" +
        '<span style="color:var(--ink-soft); font-size:.85rem">' + fmtNum(h.amount) + " " + esc(result.symbol) + "</span>" +
        '<span></span><span class="holder-bar"><div style="width:' + (h.pct != null ? Math.max(1.5, Math.min(100, h.pct)) : 0) + '%"></div></span></div>';
    }).join("");
    hBox.innerHTML = rows + (result.top10Pct != null ? '<p class="note" style="margin-top:12px">Total of the top 10 wallets: <strong>' + fmtPct(result.top10Pct, false) + "</strong> of all tokens.</p>" : "");
  } else {
    var dexFailed = result.sources.some(function (s) { return s.source === "DexScreener" && s.status === "failed"; });
    var holdersFailed = result.sources.find(function (s) { return s.source === "Solana RPC (top holders)"; });
    if (holdersFailed && holdersFailed.status === "failed") {
      hBox.innerHTML = '<p class="note">Top holder data couldn\'t be fetched. ' + esc(holdersFailed.detail) +
        '. Try checking again in a little while, or view it directly on Solscan using the button above.</p>';
    } else {
      hBox.innerHTML = '<p class="note">The blockchain returned no top holder data for this token. You can view holders directly on Solscan using the button above.</p>';
    }
  }

  /* ---------- Pools ---------- */
  if (result.pools.length) {
    $("pools").innerHTML = result.pools.map(function (p) {
      var chg = p.change24h != null ? '<span class="' + (p.change24h >= 0 ? "up" : "down") + '">' + fmtPct(p.change24h, true) + "</span>" : "—";
      var tx = (p.buys != null && p.sells != null) ? "<span>24h transactions: <strong>" + fmtNum(p.buys + p.sells) + "</strong> (" + fmtNum(p.buys) + " buys · " + fmtNum(p.sells) + " sells)</span>" : "";
      return '<div class="pool"><div class="pool-top"><span class="pool-name">' + esc(p.name) + '</span><span class="pool-dex">' + esc(p.dex) + '</span></div>' +
        '<div class="pool-grid"><span>Liquidity: <strong>' + fmtCompactUSD(p.liquidityUsd) + "</strong></span>" +
        "<span>24h change: " + chg + "</span>" + tx +
        (p.url ? '<span><a href="' + esc(p.url) + '" target="_blank" rel="noopener" style="color:var(--brand-strong); font-weight:700">Open pool ↗</a></span>' : "") +
        "</div></div>";
    }).join("");
    $("pools-card").style.display = "";
  } else {
    var dexFailed2 = result.sources.some(function (s) { return s.source === "DexScreener" && s.status === "failed"; });
    if (dexFailed2) {
      var dexDetail = (result.sources.find(function (s) { return s.source === "DexScreener"; }) || {}).detail || "";
      $("pools").innerHTML = '<p class="note">Pool data couldn\'t be loaded. ' + esc(dexDetail) +
        '. This doesn\'t mean the token has no trading pool — try checking again in a little while.</p>';
    } else {
      $("pools").innerHTML = '<p class="note">DexScreener responded and found no active trading pool for this token yet. If a token can\'t be traded, your money could get stuck — this is a major red flag.</p>';
    }
    $("pools-note").textContent = "";
  }
  if (result.pools.length) $("pools-note").textContent = result.poolsNote;

  if (result.partialFailures.length) {
    setStatus("warn", statusListHTML(
      "Some data couldn't be loaded.",
      "The results below use the sources that did respond. Here's what failed, even after automatic retries for temporary failures like rate limits:",
      result.partialFailures),
      { label: "Try again to load the missing data", onClick: function () { checkToken(address); } });
  } else {
    clearStatus();
  }
  resultBox.classList.add("show");
  var target = result.partialFailures.length ? statusBox : resultBox;
  if (target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * Read the page's facts and current state as plain JSON. Fresh copy each call;
 * never the visitor's CoinGecko key value, only whether one is saved.
 *
 * :return: The page state as plain JSON data.
 */
function getState() {
  return {
    site: {
      name: "Check Token",
      purpose: "Check any Solana token by its mint address: price, liquidity, top holders and a plain-words safety score.",
      howItWorks: [
        $("how-1").textContent,
        $("how-2").textContent,
        $("how-3").textContent,
      ],
      exampleTokens: EXAMPLES.map(function (e) { return { symbol: e.symbol, address: e.address }; }),
      links: [
        { title: "CoinGecko", url: "https://www.coingecko.com" },
        { title: "DexScreener", url: "https://dexscreener.com" },
        { title: "Solscan", url: "https://solscan.io" },
      ],
    },
    keySaved: !!getKey(),
    lastCheck: lastResult ? JSON.parse(JSON.stringify(lastResult)) : null,
  };
}

/* ---------- Events ---------- */
form.addEventListener("submit", function (e) { e.preventDefault(); checkToken(input.value); });
document.querySelectorAll(".chip").forEach(function (chip) {
  chip.addEventListener("click", function () { input.value = chip.getAttribute("data-addr"); checkToken(input.value); });
});
$("paste-btn").addEventListener("click", function () {
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.readText) {
    navigator.clipboard.readText().then(function (t) { if (t) input.value = t.trim(); input.focus(); }, function () { input.focus(); });
  } else { input.focus(); }
});
$("copy-btn").addEventListener("click", function () {
  var btn = this;
  function done() { btn.textContent = "Copied ✓"; setTimeout(function () { btn.textContent = "Copy address"; }, 1600); }
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(currentAddr).then(done, done);
  else done();
});

/**
 * The page object the assistant's actions call. One object, shared by the page
 * and the actions module (same module URL), so both see the same state.
 */
export class App {
  static page = {
    getState: getState,
    checkToken: checkToken,
  };
}
