// Pure stock data for Check Stock: no DOM, no page state. The page script
// (script.js) renders what this returns, and the action bridge
// (bridge/bridge-actions.js) calls it with no page at all.
//
// checkStockData(address, options) fetches DexScreener, CoinGecko, GoPlus and
// the Base public RPC, merges the answers and returns one plain-JSON result.
// It never invents data: a source that fails is reported per source, and a
// token that is not in the verified issuer list is said so plainly.
"use strict";

/* ---------- Verified issuer registry on Base (checked 7 Dec 2026, Stocks On Chain) ----------
   Keys are lowercase contract addresses. Values: ticker, company, issuer, what it is. */
export const KNOWN = {
  "0xb200000000000000000000c2e324d24d7eecd1fb": { ticker: "AAPLc", company: "Apple Inc.", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb20000000000000000000078ee7ce2fe4908108c": { ticker: "NVDAc", company: "NVIDIA Corporation", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb2000000000000000000001e800a7f5189430cd0": { ticker: "TSLAc", company: "Tesla, Inc.", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb2000000000000000000002d0ba3164cc74f58b7": { ticker: "GOOGLc", company: "Alphabet Inc.", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb2000000000000000000007b9fcbd005511acbd5": { ticker: "SPCXc", company: "SpaceX", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb20000000000000000000026215d755356e5043f": { ticker: "ARMc", company: "ARM Holdings", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb200000000000000000000ab99cfa739e253872b": { ticker: "MSFTc", company: "Microsoft Corporation", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb200000000000000000000d9192b6b456483c2e8": { ticker: "AMZNc", company: "Amazon.com, Inc.", issuer: "Coinbase", kind: "CB Certificate" },
  "0xb2000000000000000000008bc8786b856e61707c": { ticker: "METAc", company: "Meta Platforms, Inc.", issuer: "Coinbase", kind: "CB Certificate" },
  "0x41f7a63713e76c0ab800be03bae9f17b8a356348": { ticker: "AAPL", company: "Apple Inc.", issuer: "Dinari", kind: "dShare" },
  "0x92ecf64fdb76e60b76d78a29ad4bf9d38b7b1b97": { ticker: "NVDA", company: "NVIDIA Corporation", issuer: "Dinari", kind: "dShare" },
  "0x74ed07d83999bc5db0ffd850da0a6bd782abd39c": { ticker: "TSLA", company: "Tesla, Inc.", issuer: "Dinari", kind: "dShare" },
  "0x1a4dfa04a5c8f85ecad6ffd3c211051f8a43e280": { ticker: "GOOGL", company: "Alphabet Inc.", issuer: "Dinari", kind: "dShare" },
  "0x9b4db2271eb1fa0aee1aba7ed55e51c38ce514a3": { ticker: "SPCX", company: "SpaceX", issuer: "Dinari", kind: "dShare" },
  "0xf9011e88d8f1b5bb9b1f0b3bd604d250cf114afb": { ticker: "MSFT", company: "Microsoft Corporation", issuer: "Dinari", kind: "dShare" },
  "0xf393d07e6ca9818a601055b4bb3c48a5bb98e701": { ticker: "AMZN", company: "Amazon.com, Inc.", issuer: "Dinari", kind: "dShare" },
  "0xf6e697f80a2c0c77e9c896a23542efab2f0d16df": { ticker: "META", company: "Meta Platforms, Inc.", issuer: "Dinari", kind: "dShare" },
  "0x8a768ef1d44939e2c6e36b83a948295962d6f795": { ticker: "SPY", company: "SPDR S&P 500 ETF Trust", issuer: "Dinari", kind: "dShare" },
  "0x0d404bc1a63f7fb5c0500772dc3c3d5444cafa3a": { ticker: "QQQ", company: "Invesco QQQ Trust", issuer: "Dinari", kind: "dShare" },
  "0xc3ce78b037dda1b966d31ec7979d3f3a38571a8e": { ticker: "bCSPX", company: "iShares Core S&P 500 UCITS ETF", issuer: "Backed", kind: "bToken (tracker certificate)" },
};
export const POPULAR = [
  "0xb200000000000000000000c2e324d24d7eecd1fb",
  "0xb20000000000000000000078ee7ce2fe4908108c",
  "0xb2000000000000000000001e800a7f5189430cd0",
  "0xb2000000000000000000002d0ba3164cc74f58b7",
  "0xb2000000000000000000007b9fcbd005511acbd5",
  "0xb20000000000000000000026215d755356e5043f",
  "0xb200000000000000000000ab99cfa739e253872b",
  "0xb200000000000000000000d9192b6b456483c2e8",
  "0xb2000000000000000000008bc8786b856e61707c",
  "0xc3ce78b037dda1b966d31ec7979d3f3a38571a8e",
  "0x8a768ef1d44939e2c6e36b83a948295962d6f795",
  "0x0d404bc1a63f7fb5c0500772dc3c3d5444cafa3a",
];
export const FAMOUS = ["AAPL", "NVDA", "TSLA", "GOOGL", "GOOG", "SPCX", "SPACEX", "ARM", "MSFT", "AMZN", "META", "SPY", "QQQ", "CSPX", "APPLE", "NVIDIA", "TESLA", "ALPHABET", "MICROSOFT", "AMAZON"];

/* ---------- helpers ---------- */
export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
export function fmtUSD(n, digits) {
  if (n == null || isNaN(n)) return "—";
  if (digits == null) digits = n < 1 ? 4 : 2;
  return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function fmtCompact(n) {
  if (n == null || isNaN(n)) return "—";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return fmtUSD(n);
}
export function fmtPct(n) {
  if (n == null || isNaN(n)) return "—";
  return (n > 0 ? "+" : "") + n.toFixed(2) + "%";
}
export function shortAddr(a) { return a.slice(0, 6) + "…" + a.slice(-4); }
export function isAddress(a) { return /^0x[0-9a-fA-F]{40}$/.test(a); }

function fetchJSON(url, opts, timeoutMs, fetchFn) {
  opts = opts || {};
  fetchFn = fetchFn || globalThis.fetch;
  var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var timer = null;
  if (ctrl) {
    opts.signal = ctrl.signal;
    timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 15000);
  }
  function done() { if (timer) clearTimeout(timer); }
  return fetchFn(url, opts).then(function (r) {
    done();
    if (!r.ok) {
      var e = new Error("HTTP " + r.status);
      e.status = r.status;
      throw e;
    }
    return r.json();
  }).catch(function (e) {
    done();
    if (e && e.name === "AbortError") throw new Error("timed out waiting for a response");
    throw e;
  });
}
function settle2(p) {
  return p.then(function (v) { return { ok: true, value: v }; },
    function (e) { return { ok: false, error: e }; });
}

/* ---------- Base public RPC ---------- */
export const RPC_URL = "https://mainnet.base.org";
function rpcCall(method, params, fetchFn) {
  return fetchJSON(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params }),
  }, 12000, fetchFn).then(function (j) {
    if (j.error) throw new Error(j.error.message || "RPC error");
    return j.result;
  });
}
function decodeString(hex) {
  if (!hex || hex === "0x") return "";
  var b = hex.slice(2);
  if (b.length < 128) return "";
  var len = parseInt(b.slice(64, 128), 16);
  var data = b.slice(128, 128 + len * 2);
  var out = "";
  for (var i = 0; i < data.length; i += 2) {
    var code = parseInt(data.slice(i, i + 2), 16);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}
function decodeUint(hex) {
  if (!hex || hex === "0x") return null;
  try { return BigInt(hex); } catch (e) { return null; }
}
function loadOnChain(address, fetchFn) {
  var calls = {
    name: rpcCall("eth_call", [{ to: address, data: "0x06fdde03" }, "latest"], fetchFn).then(decodeString),
    symbol: rpcCall("eth_call", [{ to: address, data: "0x95d89b41" }, "latest"], fetchFn).then(decodeString),
    decimals: rpcCall("eth_call", [{ to: address, data: "0x313ce567" }, "latest"], fetchFn).then(function (h) {
      var u = decodeUint(h); return u == null ? null : Number(u);
    }),
    supply: rpcCall("eth_call", [{ to: address, data: "0x18160ddd" }, "latest"], fetchFn).then(decodeUint),
    code: rpcCall("eth_getCode", [address, "latest"], fetchFn),
  };
  return Promise.all([
    settle2(calls.name), settle2(calls.symbol), settle2(calls.decimals),
    settle2(calls.supply), settle2(calls.code),
  ]).then(function (r) {
    return {
      name: r[0].ok ? r[0].value : "",
      symbol: r[1].ok ? r[1].value : "",
      decimals: r[2].ok ? r[2].value : null,
      supply: r[3].ok ? r[3].value : null,
      isContract: r[4].ok ? (r[4].value && r[4].value !== "0x" && r[4].value !== "0x0") : null,
    };
  });
}

/**
 * Check one Base token contract address against the live sources and return
 * one plain-JSON result. Changes nothing on the page; the caller renders it.
 *
 * :param address: The Base contract address to check.
 * :param options: {fetchImpl}. fetchImpl replaces fetch in tests.
 * :return: A promise of the result: {ok: true, ...} with price, issuer,
 *   verdict, checklist, links and per-source status, or {ok: false, reason:
 *   "invalid-address", detail, sources} when the address is not a Base
 *   contract address.
 */
export async function checkStockData(address, options) {
  options = options || {};
  var fetchFn = options.fetchImpl || globalThis.fetch;
  address = (address || "").trim();
  if (!isAddress(address)) {
    return {
      ok: false,
      reason: "invalid-address",
      detail: "That does not look like a Base contract address. It must start with 0x and be 42 characters long.",
      sources: [],
    };
  }
  var lower = address.toLowerCase();

  var jobs = {
    dex: settle2(fetchJSON("https://api.dexscreener.com/tokens/v1/base/" + address, {}, 15000, fetchFn)),
    cg: settle2(fetchJSON("https://api.coingecko.com/api/v3/coins/base/contract/" + address, {}, 15000, fetchFn)),
    gp: settle2(fetchJSON("https://api.gopluslabs.io/api/v1/token_security/8453?contract_addresses=" + address, {}, 15000, fetchFn)),
    chain: loadOnChain(address, fetchFn),
  };
  var r = await Promise.all([jobs.dex, jobs.cg, jobs.gp, jobs.chain]);
  var dex = r[0], cg = r[1], gp = r[2], chain = r[3];
  var pairs = (dex.ok && Array.isArray(dex.value)) ? dex.value : [];
  var topPair = null;
  pairs.forEach(function (p) {
    var liq = (p.liquidity && p.liquidity.usd) || 0;
    if (!topPair || liq > ((topPair.liquidity && topPair.liquidity.usd) || 0)) topPair = p;
  });
  var cgData = cg.ok ? cg.value : null;
  var md = cgData && cgData.market_data ? cgData.market_data : null;
  var gpData = (gp.ok && gp.value && gp.value.result) ? gp.value.result[lower] || gp.value.result[address] : null;
  var known = KNOWN[lower] || null;

  var name = (topPair && topPair.baseToken && topPair.baseToken.name) ||
    (cgData && cgData.name) || chain.name || "Unknown token";
  var symbol = (topPair && topPair.baseToken && topPair.baseToken.symbol) ||
    (cgData && cgData.symbol ? cgData.symbol.toUpperCase() : "") || chain.symbol || "";
  var price = topPair ? Number(topPair.priceUsd) :
    (md && md.current_price ? Number(md.current_price.usd) : null);
  var chg24 = topPair && topPair.priceChange ? Number(topPair.priceChange.h24) :
    (md ? Number(md.price_change_percentage_24h) : null);
  var mcap = topPair && topPair.marketCap ? Number(topPair.marketCap) :
    (topPair && topPair.fdv ? Number(topPair.fdv) :
      (md && md.market_cap ? Number(md.market_cap.usd) : null));
  var vol24 = topPair && topPair.volume ? Number(topPair.volume.h24) :
    (md && md.total_volume ? Number(md.total_volume.usd) : null);
  var liq = topPair && topPair.liquidity ? Number(topPair.liquidity.usd) : null;
  var txns24 = topPair && topPair.txns ? ((topPair.txns.h24.buys || 0) + (topPair.txns.h24.sells || 0)) : null;
  var img = (topPair && topPair.info && topPair.info.imageUrl) ||
    (cgData && cgData.image ? (cgData.image.small || cgData.image.thumb) : "") || "";
  var supply = null;
  if (chain.supply != null && chain.decimals != null) {
    supply = Number(chain.supply) / Math.pow(10, chain.decimals);
  }
  var holders = gpData && gpData.holder_count != null ? Number(gpData.holder_count) : null;

  /* --- verdict + checks --- */
  var checks = [];
  var verdict = "good", verdictText = "Looks like a real tokenized stock. Still do your own research before buying anything.";
  if (known) {
    checks.push({ kind: "good", title: "Verified issuer: " + known.issuer + " (" + known.kind + ")",
      desc: "This address is in the verified list of real tokenized stocks on Base. It tracks " + known.company +
        " (" + known.ticker + "). What you hold is the issuer's " + known.kind.toLowerCase() +
        " — a tracker, not the share itself, and it gives no shareholder vote." });
  } else {
    var looksFamous = FAMOUS.some(function (f) {
      return (name && name.toUpperCase().indexOf(f) !== -1) || (symbol && symbol.toUpperCase().indexOf(f) !== -1);
    });
    if (looksFamous) {
      verdict = "bad";
      verdictText = "Warning: the name looks like a famous stock, but this address is NOT in the verified issuer list. It could be a copycat token. Do not trust it.";
      checks.push({ kind: "bad", title: "Not a verified issuer token",
        desc: "The name or symbol mentions a famous company, but this contract address is not in the verified list of Coinbase, Dinari or Backed tokens on Base. " +
          "Anyone can deploy a token with a similar name. Check the address against the issuer's own documentation before you trust it." });
    } else {
      verdict = "warn";
      verdictText = "Not in the verified issuer list. It may be a new or small tokenized stock — or something else entirely. Be careful.";
      checks.push({ kind: "warn", title: "Not in the verified issuer list",
        desc: "This address is not one of the known Coinbase, Dinari or Backed tokenized stocks on Base. It could be a newer listing, a token from another issuer, or an unrelated token. Verify the issuer yourself." });
    }
  }
  if (cgData && cgData.id) {
    checks.push({ kind: "good", title: "Listed on CoinGecko",
      desc: "This token is listed on CoinGecko, so its price and market data can be checked publicly. That is a good sign, but it is not a guarantee of safety." });
  } else {
    checks.push({ kind: "warn", title: "Not listed on CoinGecko yet",
      desc: "This token is not listed on CoinGecko — usually because it is very new, very small, or not traded on a public market. The risk is higher, so be extra careful." });
  }
  if (topPair) {
    checks.push({ kind: "good", title: "Traded on a DEX on Base",
      desc: "Top pool: " + topPair.dexId + " (" + (topPair.baseToken.symbol || "") + "/" +
        (topPair.quoteToken.symbol || "") + ") with " + fmtCompact(liq) + " liquidity and " +
        (txns24 != null ? txns24.toLocaleString("en-US") : "—") + " trades in 24h." });
  } else {
    checks.push({ kind: "warn", title: "No DEX pool found on Base",
      desc: "No trading pair was found on Base DEXs. Some real tokenized stocks (for example Backed bCSPX) are only subscribed and redeemed with the issuer, not traded on a DEX. " +
        "If there is no pool and no CoinGecko listing either, you cannot check the price on the open market." });
  }
  if (gpData) {
    var isHoney = gpData.is_honeypot === "1";
    var noBuy = gpData.cannot_buy === "1";
    var noSellAll = gpData.cannot_sell_all === "1";
    if (isHoney || noBuy || noSellAll) {
      verdict = "bad";
      verdictText = "Danger: this token shows honeypot or trading-block signals. Do not buy it.";
      checks.push({ kind: "bad", title: "Honeypot / trading blocked",
        desc: "GoPlus reports: honeypot=" + (gpData.is_honeypot || "?") + ", cannot_buy=" + (gpData.cannot_buy || "?") +
          ", cannot_sell_all=" + (gpData.cannot_sell_all || "?") + ". You may not be able to sell after buying." });
    } else {
      checks.push({ kind: "good", title: "No honeypot signal",
        desc: "GoPlus found no honeypot flag for this contract on Base. That does not prove it is safe — it only means this specific trap was not detected." });
    }
    if (gpData.is_mintable === "1") {
      checks.push({ kind: "warn", title: "Issuer can mint more tokens",
        desc: "The contract lets the issuer create new tokens. That is normal for regulated tokenized stocks (the issuer mints on subscription), but it means supply is not fixed." });
    }
    if (gpData.is_proxy === "1") {
      checks.push({ kind: "warn", title: "Upgradeable contract (proxy)",
        desc: "This is a proxy contract, so the issuer can upgrade its code. Normal for issuer-backed tokens — but it means you trust the issuer, not just the code." });
    }
    var bt = parseFloat(gpData.buy_tax || "0"), st = parseFloat(gpData.sell_tax || "0");
    if (bt > 0 || st > 0) {
      checks.push({ kind: "warn", title: "Trading tax: buy " + bt + "% / sell " + st + "%",
        desc: "A tax is taken on every trade. Make sure you understand it before buying." });
    }
    checks.push({ kind: holders != null && holders > 100 ? "good" : "warn",
      title: "Holders on Base: " + (holders != null ? holders.toLocaleString("en-US") : "—"),
      desc: holders != null && holders > 100
        ? "More than 100 wallets hold this token on Base. A real issuer token usually has many holders."
        : "Very few wallets hold this token on Base. That is normal for issuer-only tokens (like bCSPX), but for a DEX-traded token it is a warning sign." });
  } else {
    checks.push({ kind: "warn", title: "Safety data unavailable",
      desc: "GoPlus returned no safety data for this address. The checks below still use price and on-chain data, but treat the result with extra care." });
  }
  if (chain.isContract === true) {
    checks.push({ kind: "good", title: "Real contract on Base",
      desc: "The address holds contract code on Base mainnet. Name: " + (chain.name || "—") + " · Symbol: " +
        (chain.symbol || "—") + " · Decimals: " + (chain.decimals == null ? "—" : chain.decimals) +
        " · Total supply: " + (supply != null ? supply.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—") + "." });
  } else if (chain.isContract === false) {
    verdict = "bad";
    verdictText = "This address has no contract code on Base. It is not a token — check the address again.";
    checks.push({ kind: "bad", title: "No contract at this address",
      desc: "There is no contract code at this address on Base. You may have pasted a wallet address or a wrong address." });
  }

  /* --- links --- */
  var links = [];
  links.push({ title: "View on BaseScan", url: "https://basescan.org/token/" + address });
  if (topPair) links.push({ title: "View on DexScreener", url: topPair.url });
  if (cgData && cgData.id) links.push({ title: "View on CoinGecko", url: "https://www.coingecko.com/en/coins/" + cgData.id });
  links.push({ title: "Stocks On Chain directory", url: "https://stocksonchain.io" });

  var sources = [
    { source: "DexScreener", status: dex.ok ? "ok" : "failed", detail: dex.ok ? "Responded." : String((dex.error && dex.error.message) || dex.error || "request failed") },
    { source: "CoinGecko", status: cg.ok ? "ok" : "failed", detail: cg.ok ? "Responded." : String((cg.error && cg.error.message) || cg.error || "request failed") },
    { source: "GoPlus", status: gp.ok ? "ok" : "failed", detail: gp.ok ? "Responded." : String((gp.error && gp.error.message) || gp.error || "request failed") },
    { source: "Base RPC", status: chain.isContract !== null ? "ok" : "failed", detail: chain.isContract !== null ? "Responded." : "Base RPC calls failed." },
  ];

  return {
    ok: true,
    address: address,
    name: name,
    symbol: symbol,
    company: known ? known.company : null,
    issuer: known ? known.issuer : null,
    kind: known ? known.kind : null,
    price: price,
    chg24: chg24,
    mcap: mcap,
    vol24: vol24,
    liquidity: liq,
    txns24: txns24,
    supply: supply,
    decimals: chain.decimals,
    holders: holders,
    verdict: verdict,
    verdictText: verdictText,
    checks: checks,
    links: links,
    sources: sources,
    topDex: topPair ? topPair.dexId : null,
    image: img,
  };
}
