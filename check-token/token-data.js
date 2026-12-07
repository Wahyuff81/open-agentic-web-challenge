// Pure token data for Check Token: no DOM, no page state. The page script
// (script.js) renders what this returns, and the action bridge
// (bridge/bridge-actions.js) calls it with no page at all.
//
// checkTokenData(address, options) fetches CoinGecko, DexScreener and the Solana
// RPC, merges the answers and returns one plain-JSON result. It never invents
// data: a source that fails is reported per source, and "not a token" is said
// only when the Solana RPC definitively answers that the account is not a mint.
"use strict";

/* ---------- Example tokens ---------- */
export const EXAMPLES = [
  { symbol: "BONK", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { symbol: "WIF", address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { symbol: "JUP", address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "USDC", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
];

export const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/* ---------- Number formatting (English) ---------- */
export function fmtCompactUSD(v) {
  if (v == null || isNaN(v)) return "—";
  var a = Math.abs(v), s;
  function en(x, d) { return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  if (a >= 1e12) s = en(v / 1e12, 2) + "T";
  else if (a >= 1e9) s = en(v / 1e9, 2) + "B";
  else if (a >= 1e6) s = en(v / 1e6, 2) + "M";
  else if (a >= 1e3) s = en(v / 1e3, 1) + "K";
  else s = en(v, 2);
  return "$" + s;
}
export function fmtPrice(v) {
  if (v == null || isNaN(v)) return "—";
  if (v === 0) return "$0";
  var a = Math.abs(v);
  if (a >= 1) return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 0.01) return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
  var zeros = Math.floor(-Math.log10(a));
  var digits = Math.min(12, zeros + 4);
  return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
export function fmtIDR(v) {
  if (v == null || isNaN(v)) return null;
  if (v >= 100) return "Rp" + Math.round(v).toLocaleString("en-US");
  if (v >= 1) return "Rp" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  var zeros = Math.floor(-Math.log10(Math.abs(v)));
  return "Rp" + v.toLocaleString("en-US", { maximumFractionDigits: Math.min(12, zeros + 4) });
}
export function fmtPct(v, signed) {
  if (v == null || isNaN(v)) return "—";
  var s = v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (signed && v > 0 ? "+" : "") + s + "%";
}
export function fmtNum(v) {
  if (v == null || isNaN(v)) return "—";
  if (v >= 1e9) return (v / 1e9).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "B";
  if (v >= 1e6) return (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "M";
  if (v >= 1e3) return (v / 1e3).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "K";
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
export function shortAddr(a) { return a && a.length > 12 ? a.slice(0, 6) + "…" + a.slice(-5) : a; }
export function uiAmt(h, fallbackDecimals) {
  if (h.uiAmountString != null) return parseFloat(h.uiAmountString);
  if (h.uiAmount != null) return h.uiAmount;
  return parseFloat(h.amount) / Math.pow(10, h.decimals != null ? h.decimals : (fallbackDecimals || 0));
}
export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
export function timeAgo(ts) {
  var d = Date.now() - ts, day = 86400000;
  if (d < day) return "less than a day";
  var days = Math.floor(d / day);
  if (days < 30) return days + (days === 1 ? " day" : " days");
  if (days < 365) { var m = Math.floor(days / 30); return m + (m === 1 ? " month" : " months"); }
  var y = days / 365;
  return y.toLocaleString("en-US", { maximumFractionDigits: 1 }) + (y < 1.5 ? " year" : " years");
}

/* ---------- Network ----------
   Every failure carries a structured reason (kind/status/detail) so the caller
   can tell "source responded: not a token" apart from "source never answered".
   Temporary failures (rate limit, server error, network, timeout) are retried
   automatically with a delay before being reported. */
export function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
function makeError(kind, reason, status, retryAfterMs, transient, detail) {
  var e = new Error(reason);
  e.kind = kind; e.reason = reason; e.status = status || null;
  e.retryAfterMs = retryAfterMs || null; e.transient = !!transient;
  e.detail = detail || ""; e.attempts = 1;
  return e;
}
function httpReason(status) {
  if (status === 429) return "rate limit (HTTP 429) — too many requests in a short time";
  if (status === 401) return "unauthorized (HTTP 401) — the request was rejected, possibly an invalid API key";
  if (status === 403) return "request blocked (HTTP 403)";
  if (status === 404) return "not found (HTTP 404)";
  if (status >= 500) return "server error (HTTP " + status + ")";
  return "HTTP " + status + " error";
}
function parseRetryAfter(header) {
  if (!header) return null;
  var secs = parseInt(header, 10);
  if (!isNaN(secs)) return secs * 1000;
  var when = Date.parse(header);
  return isNaN(when) ? null : Math.max(0, when - Date.now());
}
function extractDetail(parsed) {
  if (!parsed || typeof parsed !== "object") return "";
  var msg = (parsed.status && parsed.status.error_message) || parsed.error_message ||
    (typeof parsed.error === "string" ? parsed.error : "") || parsed.message || "";
  msg = String(msg).trim();
  return msg.length > 160 ? msg.slice(0, 157) + "…" : msg;
}
function fetchJSON(url, opts, timeoutMs, fetchFn, sleepFn) {
  opts = opts || {}; timeoutMs = timeoutMs || 15000;
  fetchFn = fetchFn || globalThis.fetch;
  sleepFn = sleepFn || sleep;
  var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var timedOut = false, timer = null;
  if (ctrl) {
    opts.signal = ctrl.signal;
    timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, timeoutMs);
  }
  function done() { if (timer) clearTimeout(timer); }
  return fetchFn(url, opts).then(function (r) {
    return r.text().then(function (text) {
      done();
      var parsed = null, parseOk = true;
      if (text) { try { parsed = JSON.parse(text); } catch (e) { parseOk = false; } }
      if (!r.ok) {
        throw makeError("http", httpReason(r.status), r.status,
          parseRetryAfter(r.headers && r.headers.get ? r.headers.get("Retry-After") : null),
          r.status === 429 || r.status >= 500, extractDetail(parsed));
      }
      if (!parseOk) throw makeError("parse", "returned an unreadable response (not JSON)", r.status, null, true, "");
      return parsed;
    });
  }, function (err) {
    done();
    if (timedOut || (err && err.name === "AbortError")) {
      throw makeError("timeout", "timed out after " + Math.round(timeoutMs / 1000) + "s waiting for a response", null, null, true, "");
    }
    throw makeError("network", "network error — your browser couldn't reach the server (connection problem, or the request was blocked)", null, null, true, "");
  });
}
/* Retry temporary failures with a growing delay; honour Retry-After when sent. */
function fetchWithRetry(label, url, opts, timeoutMs, onRetry, fetchFn, sleepFn) {
  function attempt(n) {
    return fetchJSON(url, opts, timeoutMs, fetchFn, sleepFn).catch(function (err) {
      err.attempts = n;
      var maxAttempts = err.kind === "timeout" ? 2 : 3;
      if (!err.transient || n >= maxAttempts) throw err;
      var delay = err.retryAfterMs != null
        ? Math.min(8000, Math.max(1000, err.retryAfterMs))
        : (err.status === 429 ? (n === 1 ? 2000 : 6000) : (n === 1 ? 1000 : 3000));
      delay += Math.round(Math.random() * 400);
      if (onRetry) onRetry(label, err, delay, n + 1, maxAttempts);
      return (sleepFn || sleep)(delay).then(function () { return attempt(n + 1); });
    });
  }
  return attempt(1);
}
export const RPC_ENDPOINTS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
function rpcCall(method, params, label, onRetry, fetchFn, sleepFn) {
  var body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params });
  /* Public RPCs rate-limit some calls (e.g. getTokenLargestAccounts) with 429.
     Rotate between endpoints with increasing delays before giving up — but stop
     at once on a definitive RPC answer (e.g. "not a Token mint"), and keep the
     last real error so the caller can report why it failed. */
  var delays = [0, 900, 0, 2000, 0, 3500]; /* wait before attempts 2..7 */
  var timeouts = 0;
  function attempt(i) {
    var url = RPC_ENDPOINTS[i % RPC_ENDPOINTS.length];
    return fetchJSON(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body }, 12000, fetchFn, sleepFn)
      .then(function (j) {
        if (j && j.error) {
          var msg = j.error.message || "unknown RPC error";
          var transient = j.error.code === -32005 || j.error.code === -32603 ||
            /rate|too many|behind|timeout|busy|try again/i.test(msg);
          throw makeError("rpc", "RPC error" + (j.error.code ? " " + j.error.code : "") + ": " + msg,
            null, null, transient, "");
        }
        return j ? j.result : null;
      })
      .catch(function (err) {
        if (err.kind === "timeout") timeouts++;
        var retryable = err.transient || err.status === 403;
        if (!retryable || i >= delays.length || timeouts >= 2) {
          var finalErr = makeError(err.kind,
            "request failed after " + (i + 1) + (i === 0 ? " attempt" : " attempts") +
              " across " + RPC_ENDPOINTS.length + " RPC endpoints — last error: " + err.reason,
            err.status, null, err.transient, err.detail);
          finalErr.attempts = i + 1; finalErr.attemptsIncluded = true;
          throw finalErr;
        }
        var delay = err.retryAfterMs != null
          ? Math.min(8000, Math.max(500, err.retryAfterMs)) : delays[i];
        if (onRetry) onRetry(label, err, delay, i + 2, delays.length + 1);
        return (sleepFn || sleep)(delay).then(function () { return attempt(i + 1); });
      });
  }
  return attempt(0);
}
function settle(p) { return p.then(function (v) { return { ok: true, v: v }; }, function (e) { return { ok: false, e: e }; }); }
/* "CoinGecko: rate limit (HTTP 429) — … (tried 3 times)" */
export function describeError(label, err) {
  if (!err) return label + ": unknown error";
  var s = label + ": " + (err.reason || err.message || "unknown error");
  if (err.detail && s.indexOf(err.detail) === -1) s += " — " + err.detail;
  if (!err.attemptsIncluded && err.attempts > 1) s += " (tried " + err.attempts + " times)";
  return s;
}

/* One line per data source: what it answered, or exactly why it failed. */
function sourceLines(r, hadKey, mintDetail) {
  var lines = [];
  if (r.cg.ok) lines.push("CoinGecko: responded — this token is listed there.");
  else if (r.cg.e && r.cg.e.status === 404) lines.push("CoinGecko: responded — this token isn't listed there (HTTP 404).");
  else lines.push(describeError("CoinGecko", r.cg.e));
  if (r.dex.ok) {
    var n = (r.dex.v && r.dex.v.pairs) ? r.dex.v.pairs.length : 0;
    lines.push(n ? "DexScreener: responded — found " + n + (n === 1 ? " trading pair." : " trading pairs.")
                 : "DexScreener: responded — no trading pairs found for this address.");
  } else lines.push(describeError("DexScreener", r.dex.e));
  if (r.mint.ok) lines.push(mintDetail);
  else lines.push(describeError("Solana RPC (mint check)", r.mint.e));
  if (hadKey && r.onchain) {
    if (r.onchain.ok) lines.push("CoinGecko on-chain (with your key): responded.");
    else if (r.onchain.e && r.onchain.e.status === 404) lines.push("CoinGecko on-chain (with your key): responded — token not in its on-chain database (HTTP 404).");
    else lines.push(describeError("CoinGecko on-chain (with your key)", r.onchain.e));
  }
  return lines;
}
/* Sources that failed while others succeeded. A 404 from CoinGecko is an answer
   ("not listed"), not a failure. */
function partialFailures(r, hadKey, mintState) {
  var lines = [];
  if (!r.cg.ok && !(r.cg.e && r.cg.e.status === 404)) lines.push(describeError("CoinGecko", r.cg.e));
  if (!r.dex.ok) lines.push(describeError("DexScreener", r.dex.e));
  if (!r.mint.ok) lines.push(describeError("Solana RPC (mint check)", r.mint.e));
  if (!r.largest.ok && mintState !== "not-mint") lines.push(describeError("Solana RPC (top holders)", r.largest.e));
  if (hadKey && r.onchain && !r.onchain.ok && !(r.onchain.e && r.onchain.e.status === 404))
    lines.push(describeError("CoinGecko on-chain (with your key)", r.onchain.e));
  if (hadKey && r.poolsPro && !r.poolsPro.ok && !(r.poolsPro.e && r.poolsPro.e.status === 404))
    lines.push(describeError("CoinGecko pools (with your key)", r.poolsPro.e));
  return lines;
}

/**
 * Check one Solana token mint address against the live sources and return one
 * plain-JSON result. Changes nothing on the page; the caller renders it.
 *
 * :param address: The token mint address to check.
 * :param options: {key, fetchImpl, onRetry, sleepFn}. key is the visitor's own
 *   CoinGecko API key (optional); fetchImpl replaces fetch in tests; onRetry
 *   is called with (label, error, delayMs, nextAttempt, maxAttempts) on each
 *   automatic retry; sleepFn replaces the retry wait in tests.
 * :return: A promise of the result: {ok: true, ...} with price, liquidity,
 *   holders, score, verdict, checklist, pools, links and per-source status,
 *   or {ok: false, reason: "invalid-address" | "not-a-token" |
 *   "could-not-load", detail, sources}.
 */
export async function checkTokenData(address, options) {
  options = options || {};
  var fetchFn = options.fetchImpl || globalThis.fetch;
  var sleepFn = options.sleepFn || sleep;
  var onRetry = options.onRetry || null;
  var key = options.key || "";
  address = (address || "").trim();
  if (!ADDRESS_RE.test(address)) {
    return {
      ok: false,
      reason: "invalid-address",
      detail: "That address doesn't look valid. A Solana token address is usually 32–44 letters and numbers. Try copying the token address again.",
      sources: [],
    };
  }

  var cgUrl = "https://api.coingecko.com/api/v3/coins/solana/contract/" + address +
    "?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false";
  var jobs = {
    cg: settle(fetchWithRetry("CoinGecko", cgUrl, {}, 15000, onRetry, fetchFn, sleepFn)),
    dex: settle(fetchWithRetry("DexScreener", "https://api.dexscreener.com/latest/dex/tokens/" + address, {}, 15000, onRetry, fetchFn, sleepFn)),
    mint: settle(rpcCall("getAccountInfo", [address, { encoding: "jsonParsed" }], "Solana RPC (mint check)", onRetry, fetchFn, sleepFn)),
    largest: settle(rpcCall("getTokenLargestAccounts", [address], "Solana RPC (top holders)", onRetry, fetchFn, sleepFn)),
  };
  if (key) {
    var proHeaders = { "x-cg-pro-api-key": key, "accept": "application/json" };
    jobs.onchain = settle(fetchWithRetry("CoinGecko on-chain (with your key)", "https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/" + address, { headers: proHeaders }, 15000, onRetry, fetchFn, sleepFn));
    jobs.poolsPro = settle(fetchWithRetry("CoinGecko pools (with your key)", "https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/" + address + "/pools?page=1", { headers: proHeaders }, 15000, onRetry, fetchFn, sleepFn));
  }
  var keys = Object.keys(jobs);
  var vals = await Promise.all(keys.map(function (k) { return jobs[k]; }));
  var r = {}; keys.forEach(function (k, i) { r[k] = vals[i]; });
  var hadKey = !!key;

  /* --- On-chain data: mint ---
     mintState is "mint", "not-mint" (RPC answered definitively: no such account,
     or the account is a wallet/token account), or "unknown" (RPC failed or
     couldn't parse the account). Only "not-mint" may produce the "wasn't found
     as a token" message. */
  var mintInfo = null, isMint = false, mintState = "unknown", mintDetail = "";
  if (r.mint.ok) {
    var account = r.mint.v && r.mint.v.value;
    if (!account) {
      mintState = "not-mint";
      mintDetail = "Solana RPC: responded — this account doesn't exist on the Solana blockchain.";
    } else {
      var parsed = account.data && account.data.parsed;
      if (parsed && parsed.type === "mint") {
        isMint = true; mintInfo = parsed.info; mintState = "mint";
        mintDetail = "Solana RPC: responded — this account is a token mint.";
      } else if (parsed && parsed.type) {
        mintState = "not-mint";
        mintDetail = "Solana RPC: responded — this account exists but is not a token mint" +
          (account.data.program ? " (program: " + account.data.program + ", type: " + parsed.type + ")" : "") +
          ". It may be a regular wallet or token account.";
      } else if (account.owner === "11111111111111111111111111111111") {
        mintState = "not-mint";
        mintDetail = "Solana RPC: responded — this is a regular wallet address (System Program account), not a token mint.";
      } else {
        mintDetail = "Solana RPC: responded — this account exists, but it couldn't be recognized as a token mint.";
      }
    }
  }
  var cgState = r.cg.ok ? "listed" : (r.cg.e && r.cg.e.status === 404 ? "not-listed" : "failed");
  var dexState = !r.dex.ok ? "failed"
    : (r.dex.v && r.dex.v.pairs && r.dex.v.pairs.length ? "pairs" : "no-pairs");
  var onchainOk = !!(hadKey && r.onchain && r.onchain.ok && r.onchain.v && r.onchain.v.data);
  var confirmed = isMint || cgState === "listed" || dexState === "pairs" || onchainOk;

  var sources = [];
  sources.push({
    source: "CoinGecko",
    status: r.cg.ok ? "ok" : (r.cg.e && r.cg.e.status === 404 ? "not-listed" : "failed"),
    detail: r.cg.ok ? "Responded — this token is listed there."
      : (r.cg.e && r.cg.e.status === 404 ? "Responded — this token isn't listed there (HTTP 404)." : describeError("CoinGecko", r.cg.e)),
  });
  sources.push({
    source: "DexScreener",
    status: r.dex.ok ? "ok" : "failed",
    detail: r.dex.ok
      ? (((r.dex.v && r.dex.v.pairs) ? r.dex.v.pairs.length : 0) + " trading pair(s) found.")
      : describeError("DexScreener", r.dex.e),
  });
  sources.push({
    source: "Solana RPC (mint check)",
    status: r.mint.ok ? mintState : "failed",
    detail: r.mint.ok ? mintDetail : describeError("Solana RPC (mint check)", r.mint.e),
  });
  sources.push({
    source: "Solana RPC (top holders)",
    status: r.largest.ok ? "ok" : "failed",
    detail: r.largest.ok ? "Responded." : describeError("Solana RPC (top holders)", r.largest.e),
  });
  if (hadKey && r.onchain) {
    sources.push({
      source: "CoinGecko on-chain",
      status: r.onchain.ok ? "ok" : (r.onchain.e && r.onchain.e.status === 404 ? "not-listed" : "failed"),
      detail: r.onchain.ok ? "Responded."
        : (r.onchain.e && r.onchain.e.status === 404 ? "Responded — token not in its on-chain database (HTTP 404)." : describeError("CoinGecko on-chain", r.onchain.e)),
    });
  }

  if (!confirmed) {
    var lines = sourceLines(r, hadKey, mintDetail);
    if (mintState === "not-mint") {
      /* The blockchain itself answered: this really isn't a token. */
      return {
        ok: false,
        reason: "not-a-token",
        detail: "The address may be wrong, or it may be a regular wallet address (not a token/mint address). Please double-check on Solscan. What each source said: " + lines.join(" "),
        sources: sources,
        sourceLines: lines,
      };
    }
    /* No source could confirm the token, and at least one failed or was
       inconclusive — never blame the address for a network/API failure. */
    return {
      ok: false,
      reason: "could-not-load",
      detail: "This doesn't mean the address is wrong — the data sources below failed or couldn't confirm it, even after automatic retries for temporary failures like rate limits. What each source said: " + lines.join(" "),
      sources: sources,
      sourceLines: lines,
    };
  }
  var failures = partialFailures(r, hadKey, mintState);

  /* --- Merge market data --- */
  var cg = r.cg.ok ? r.cg.v : null;
  var md = cg && cg.market_data ? cg.market_data : null;
  var pairs = (r.dex.ok && r.dex.v && r.dex.v.pairs) ? r.dex.v.pairs.filter(function (p) { return p.chainId === "solana"; }) : [];
  pairs.sort(function (a, b) { return ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0); });
  var topPair = pairs[0] || null;

  var name = (cg && cg.name) || (topPair && topPair.baseToken.name) || "Unknown token";
  var symbol = ((cg && cg.symbol) || (topPair && topPair.baseToken.symbol) || "?").toUpperCase();
  var image = (cg && cg.image && (cg.image.large || cg.image.small)) || (topPair && topPair.info && topPair.info.imageUrl) || "";
  var priceUsd = (md && md.current_price && md.current_price.usd != null) ? md.current_price.usd
    : (topPair && topPair.priceUsd != null ? parseFloat(topPair.priceUsd) : null);
  var priceIdr = (md && md.current_price && md.current_price.idr != null) ? md.current_price.idr : null;
  var change24 = (md && md.price_change_percentage_24h != null) ? md.price_change_percentage_24h
    : (topPair && topPair.priceChange ? topPair.priceChange.h24 : null);
  var mcap = (md && md.market_cap && md.market_cap.usd != null) ? md.market_cap.usd
    : (topPair && topPair.marketCap != null ? topPair.marketCap : null);
  var fdv = (md && md.fully_diluted_valuation && md.fully_diluted_valuation.usd != null) ? md.fully_diluted_valuation.usd
    : (topPair && topPair.fdv != null ? topPair.fdv : null);
  var vol24 = (md && md.total_volume && md.total_volume.usd != null) ? md.total_volume.usd
    : (topPair && topPair.volume ? topPair.volume.h24 : null);
  var liquidity = null;
  if (pairs.length) { liquidity = pairs.reduce(function (s, p) { return s + ((p.liquidity && p.liquidity.usd) || 0); }, 0); }
  var oldestPair = null;
  pairs.forEach(function (p) { if (p.pairCreatedAt && (!oldestPair || p.pairCreatedAt < oldestPair)) oldestPair = p.pairCreatedAt; });

  /* --- CoinGecko on-chain data (when a key is used) --- */
  var onchainNote = "";
  if (hadKey) {
    if (r.onchain && r.onchain.ok && r.onchain.v && r.onchain.v.data && r.onchain.v.data.attributes) {
      var at = r.onchain.v.data.attributes;
      if (priceUsd == null && at.price_usd != null) priceUsd = parseFloat(at.price_usd);
      if (mcap == null && at.market_cap_usd != null) mcap = parseFloat(at.market_cap_usd);
      if (fdv == null && at.fdv_usd != null) fdv = parseFloat(at.fdv_usd);
      if (vol24 == null && at.volume_usd && at.volume_usd.h24 != null) vol24 = parseFloat(at.volume_usd.h24);
      if (!image && at.image_url) image = at.image_url;
      if (name === "Unknown token" && at.name) { name = at.name; symbol = (at.symbol || symbol).toUpperCase(); }
    } else if (r.onchain && !r.onchain.ok && r.onchain.e && r.onchain.e.status === 404) {
      /* An answer, not a failure — other failures are listed above the results. */
      onchainNote = "CoinGecko on-chain data: this token isn't in its on-chain database yet — the results use standard CoinGecko & DexScreener data.";
    }
  }

  /* --- Top holders --- */
  var supplyUi = null, decimals = null;
  if (mintInfo) {
    decimals = mintInfo.decimals;
    supplyUi = parseFloat(mintInfo.supply) / Math.pow(10, decimals);
  }
  var holders = null, top1Pct = null, top10Pct = null;
  if (r.largest.ok && r.largest.v && r.largest.v.value && r.largest.v.value.length) {
    holders = r.largest.v.value;
    if (supplyUi) {
      var sumPct = function (n) {
        var s = 0;
        holders.slice(0, n).forEach(function (h) { s += uiAmt(h, decimals); });
        return s / supplyUi * 100;
      };
      top1Pct = sumPct(1); top10Pct = sumPct(10);
    }
  }

  /* --- Safety score (missing data deducts nothing) --- */
  var score = 100, checks = [];
  if (mintInfo) {
    if (mintInfo.mintAuthority) {
      score -= 35;
      checks.push({ kind: "bad", title: "The creator can still mint new tokens", desc: "Mint authority is still active. That means the token creator can increase the supply at any time — your tokens may no longer be scarce and the price could fall. This is the most common red flag in scam tokens." });
    } else {
      checks.push({ kind: "good", title: "Can't be minted arbitrarily anymore", desc: "Mint authority has been revoked. The circulating supply can't be increased at the creator's whim. This is good news." });
    }
    if (mintInfo.freezeAuthority) {
      score -= 25;
      checks.push({ kind: "bad", title: "Your tokens could be frozen by someone else", desc: "Freeze authority is still active. Whoever holds it can freeze tokens in your wallet so they can't be sold or moved. Be careful." });
    } else {
      checks.push({ kind: "good", title: "No one can freeze your tokens", desc: "Freeze authority has been revoked. No party can unilaterally freeze tokens in your wallet." });
    }
  } else if (!r.mint.ok) {
    checks.push({ kind: "na", title: "On-chain safety data couldn't be loaded", desc: describeError("Solana RPC (mint check)", r.mint.e) + ". So the mint/freeze authority check couldn't be done — this says nothing about the token itself. Try checking again in a little while." });
  } else {
    checks.push({ kind: "na", title: "On-chain safety data couldn't be confirmed", desc: mintDetail + " So the mint/freeze authority check couldn't be done." });
  }
  if (top10Pct != null) {
    var kind = top10Pct > 50 ? "bad" : (top10Pct > 25 ? "warn" : "good");
    if (top10Pct > 50) score -= 20; else if (top10Pct > 25) score -= 10;
    checks.push({ kind: kind, title: "Top 10 wallets hold " + fmtPct(top10Pct, false) + " of all tokens", desc:
      top10Pct > 50 ? "This token is concentrated in just a few wallets. If they sell all at once, the price could crash in an instant."
        : top10Pct > 25 ? "A fairly large share of the token is held by a few wallets. That's common for many tokens, but still worth watching."
        : "Distribution is fairly even — no small group of wallets controls this token. This is good news." });
  } else if (!r.largest.ok) {
    checks.push({ kind: "na", title: "Holder distribution couldn't be calculated", desc: describeError("Solana RPC (top holders)", r.largest.e) + ". Try again later." });
  } else {
    checks.push({ kind: "na", title: "Holder distribution couldn't be calculated", desc: "The largest wallets loaded, but the total supply is unknown because the mint data couldn't be read, so percentages can't be worked out." });
  }
  if (liquidity != null) {
    var lk = liquidity >= 1000000 ? "good" : (liquidity >= 100000 ? "warn" : "bad");
    if (liquidity < 10000) score -= 20; else if (liquidity < 100000) score -= 10; else if (liquidity < 500000) score -= 4;
    checks.push({ kind: lk, title: "Total liquidity " + fmtCompactUSD(liquidity), desc:
      liquidity >= 1000000 ? "Liquidity is large — you can buy and sell easily and the price is hard to manipulate."
        : liquidity >= 100000 ? "Liquidity is moderate. You can still trade, but large transactions may move the price."
        : "Liquidity is small — the token is hard to sell, and the price can swing wildly. This is often a sign of a risky token." });
  } else if (dexState === "failed") {
    /* Missing data is not evidence of no pool — no points deducted. */
    checks.push({ kind: "na", title: "Liquidity couldn't be loaded", desc: describeError("DexScreener", r.dex.e) + ". This doesn't mean the token has no trading pool — the data just couldn't be fetched." });
  } else {
    checks.push({ kind: "na", title: "Liquidity unknown", desc: "DexScreener responded and found no active trading pool for this token on a DEX yet. A token you can't sell again is the biggest risk — be careful." });
    score -= 15;
  }
  if (cg) {
    checks.push({ kind: "good", title: "Listed on CoinGecko", desc: "This token is listed on CoinGecko, so its price and market data can be checked publicly. It's not a guarantee of safety, but it is more transparent." });
  } else if (cgState === "not-listed") {
    score -= 5;
    checks.push({ kind: "warn", title: "Not listed on CoinGecko yet", desc: "CoinGecko responded: this token isn't listed there yet — usually because it's very new or very small. The risk is higher, so be extra careful." });
  } else {
    checks.push({ kind: "na", title: "CoinGecko status unknown", desc: describeError("CoinGecko", r.cg.e) + ". So it couldn't be checked whether this token is listed there — no points deducted for missing data." });
  }
  if (oldestPair) {
    checks.push({ kind: Date.now() - oldestPair < 7 * 86400000 ? "warn" : "good",
      title: "Trading started " + timeAgo(oldestPair) + " ago",
      desc: Date.now() - oldestPair < 7 * 86400000 ? "This token is still very new. New tokens are the ones most often used for scams (rug pulls)."
        : "This token has been trading for a while, so it's not something that just appeared yesterday." });
  }
  score = Math.max(0, Math.min(100, score));
  var verdict = score >= 75 ? "good" : (score >= 50 ? "warn" : "bad");
  var verdictText = verdict === "good" ? "Risk looks low" : (verdict === "warn" ? "Caution — some warning signs" : "High risk — don't rush in");
  var verdictSub = (verdict === "good" ? "From this quick check, no major red flags were found. Still do your own check before buying."
    : verdict === "warn" ? "There are a few things to pay attention to in the checklist below before you decide."
    : "Serious red flags were found. Read the checklist below carefully before touching this token.") +
    (failures.length ? " Some data couldn't be loaded (see the notice above), so this score is based only on the data that did load." : "");

  /* --- Links --- */
  var links = [];
  if (cg && cg.id) links.push({ title: "View on CoinGecko", url: "https://www.coingecko.com/en/coins/" + cg.id });
  links.push({ title: "View on Solscan", url: "https://solscan.io/token/" + address });
  if (topPair) links.push({ title: "View on DexScreener", url: topPair.url });
  if (cg && cg.links && cg.links.homepage && cg.links.homepage[0]) links.push({ title: "Official website", url: cg.links.homepage[0] });

  /* --- Pools (top 3) --- */
  var poolList = [], poolsSource = "";
  if (hadKey && r.poolsPro && r.poolsPro.ok && r.poolsPro.v && r.poolsPro.v.data && r.poolsPro.v.data.length) {
    var dexNames = {};
    (r.poolsPro.v.included || []).forEach(function (inc) { if (inc.type === "dex") dexNames[inc.id] = inc.attributes.name; });
    poolList = r.poolsPro.v.data.slice(0, 3).map(function (p) {
      var a = p.attributes, rel = p.relationships && p.relationships.dex && p.relationships.dex.data;
      return {
        name: a.name, dex: (rel && dexNames[rel.id]) || "CoinGecko",
        liquidityUsd: a.reserve_in_usd != null ? parseFloat(a.reserve_in_usd) : null,
        change24h: a.price_change_percentage && a.price_change_percentage.h24 != null ? parseFloat(a.price_change_percentage.h24) : null,
        buys: a.transactions && a.transactions.h24 ? a.transactions.h24.buys : null,
        sells: a.transactions && a.transactions.h24 ? a.transactions.h24.sells : null,
        url: "https://www.geckoterminal.com/solana/pools/" + a.address,
      };
    });
    poolsSource = "coingecko";
  } else if (pairs.length) {
    poolList = pairs.slice(0, 3).map(function (p) {
      return {
        name: p.baseToken.symbol + " / " + p.quoteToken.symbol, dex: p.dexId,
        liquidityUsd: p.liquidity ? p.liquidity.usd : null,
        change24h: p.priceChange ? p.priceChange.h24 : null,
        buys: p.txns && p.txns.h24 ? p.txns.h24.buys : null,
        sells: p.txns && p.txns.h24 ? p.txns.h24.sells : null,
        url: p.url,
      };
    });
    poolsSource = "dexscreener";
  }

  var updated = cg && cg.last_updated ? new Date(cg.last_updated) : null;
  var marketNote = "Data sources: CoinGecko" + (pairs.length ? " and DexScreener" : "") +
    (updated ? " · Last updated by CoinGecko: " + updated.toLocaleString("en-US") : "") +
    (onchainNote ? " · " + onchainNote : "");
  var poolsNote = poolsSource === "coingecko" ? "Pool list from the CoinGecko Onchain API."
    : poolsSource === "dexscreener"
      ? (hadKey ? "Pool list from DexScreener (CoinGecko pool data wasn't used — see the notice above if it failed to load)." : "Pool list from DexScreener. Enter a CoinGecko API key above to get the pool list directly from the CoinGecko Onchain API.")
      : "";

  var holderList = null;
  if (holders && holders.length) {
    holderList = holders.slice(0, 10).map(function (h) {
      var amt = uiAmt(h, decimals);
      return { address: h.address, amount: amt, pct: supplyUi ? amt / supplyUi * 100 : null };
    });
  }

  return {
    ok: true,
    address: address,
    name: name,
    symbol: symbol,
    image: image,
    priceUsd: priceUsd,
    priceIdr: priceIdr,
    change24h: change24,
    liquidityUsd: liquidity,
    volume24h: vol24,
    marketCap: mcap,
    fdv: fdv,
    supply: supplyUi,
    decimals: decimals,
    top1Pct: top1Pct,
    top10Pct: top10Pct,
    score: score,
    verdict: verdict,
    verdictText: verdictText,
    verdictSub: verdictSub,
    checks: checks,
    pools: poolList,
    poolsSource: poolsSource,
    poolsNote: poolsNote,
    links: links,
    sources: sources,
    partialFailures: failures,
    holders: holderList,
    tradingAge: oldestPair ? timeAgo(oldestPair) : null,
    marketNote: marketNote,
    onchainNote: onchainNote,
    updated: updated ? updated.toISOString() : null,
  };
}
