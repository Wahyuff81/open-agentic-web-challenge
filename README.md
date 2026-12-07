# Open Agentic Web Challenge 2026 — Check Token & Check Stock

Two agentified websites that call each other: an assistant that checks Solana
tokens in plain words, and a peer assistant that checks tokenized stocks on
Base. Built for the [Open Agentic Web Challenge 2026](https://cognizant-agenticweb.devpost.com/)
(Cognizant × MIT NANDA × Mozilla Otari × AWS), following the open agentic web
spec (MVP Profile 0.3). Everything here is open source (Apache-2.0 runtime
from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)).

## Live sites (after GitHub Pages is enabled — see "How to publish")

- Check Token: https://wahyuff81.github.io/open-agentic-web-challenge/check-token/
- Check Stock: https://wahyuff81.github.io/open-agentic-web-challenge/check-stock/

## The two networks

| Network | Site | Front agent | Actions | Bridge shares |
| --- | --- | --- | --- | --- |
| `check_token` | Check Token — paste a Solana mint address, get price, liquidity, top holders and a plain-words safety score (0–100) | `check_token_assistant` | `get_token_state` (read), `check_token` (read) | `check_token` read, with every site (`"*"`) — it returns only public facts |
| `check_stock` | Check Stock — paste a Base contract address, get price, verified issuer, safety checks and holders for tokenized stocks | `check_stock_assistant` | `get_stock_state` (read), `check_stock` (read), `add_to_basket` (write, reversible, page-local only) | `check_stock` read only, with every site (`"*"`) — the basket write is never shared |

Each assistant answers in plain words, never invents a price or a score, and
says which data source failed instead of guessing when a source is down. The
peer call (Solana token → Check Stock for stocks, and back) happens only after
the visitor agrees on a consent card. Neither site buys, sells, swaps, holds
money, connects a wallet, or signs anything.

## Layout

```
open-agentic-web-challenge/
├── README.md                  ← this file
├── check-token/               ← Check Token agentified site
│   ├── index.html             ← the page (module script.js, assistant section)
│   ├── script.js / token-data.js
│   ├── site-actions.js        ← website_* tools
│   ├── site.js                ← assistant mount (greeting, consent, dialogs)
│   ├── check_token.hocon      ← network source of truth
│   ├── check_token.network.json (generated — never hand-edit)
│   ├── agent-manifest.json    ← networks, allowed_peers, llm_router
│   ├── links.json, agent-mcp.json, .well-known/, bridge/
│   ├── runtime/               ← nsDeploy runtime, copied unchanged
│   └── tests/                 ← node --test suite (stubbed data, no live calls)
└── check-stock/               ← Check Stock agentified site (same pattern)
    ├── index.html
    ├── script.js / stock-data.js
    ├── site-actions.js
    ├── site.js
    ├── check_stock.hocon
    ├── check_stock.network.json (generated — never hand-edit)
    ├── agent-manifest.json
    ├── links.json, agent-mcp.json, .well-known/, bridge/
    ├── runtime/
    └── tests/
```

Default model: `alibaba/qwen3.8-flash` on hosted Otari. The host pays for no
LLM calls: the visitor brings their own key (Otari free credits for Devpost
registrants, or any BYOK provider that allows browser requests) in the
assistant's own settings panel. The assistant never asks for a key in chat,
and no key is stored in this repo — never commit one.

## How to publish (GitHub Pages)

Do this from the `open-agentic-web-challenge/` folder (this repo root).

1. **Create the repo on GitHub** (account `Wahyuff81`, in a browser):
   new public repository named `open-agentic-web-challenge`. Do not reuse the
   `cek-token` repo — this bundle stays separate. Do not add a README,
   `.gitignore`, or license from the GitHub form (this folder already has
   its README).
2. **Push this folder:**
   ```bash
   git init
   git add .
   git commit -m "Agentified Check Token + Check Stock for Open Agentic Web Challenge 2026"
   git branch -M main
   git remote add origin https://github.com/Wahyuff81/open-agentic-web-challenge.git
   git push -u origin main
   ```
3. **Enable GitHub Pages:** repo → Settings → Pages → "Deploy from a branch" →
   branch `main`, folder `/ (root)` → Save. GitHub Pages sends
   `Access-Control-Allow-Origin: *` by default and no `X-Frame-Options`,
   which is what the agent manifests, network JSONs, `.well-known/` files,
   and the `bridge/` page need.
4. **Wait a few minutes, then open both URLs** from the "Live sites" section
   above and check:
   - `…/check-token/agent-manifest.json` loads,
   - `…/check-token/check_token.network.json` loads,
   - `…/check-token/.well-known/nsdeploy.json` loads,
   - the same three under `…/check-stock/`,
   - both pages render and the assistant section appears.

## Verifying after hosting (live peer check)

The local build is verified: `build_network.mjs` + `--check` clean (0 errors,
0 warnings) and `node --test` passes 18/18 (Check Token) and 21/21
(Check Stock) with stubbed data. But the **live peer check can only run after
hosting is live** — the tests use localhost origins and stubbed API answers,
so they cannot prove the two public sites can call each other. Once Pages is
up, run from the cloned `agentic-web` repo:

```bash
node skills/agentify-website/scripts/check_partner.mjs https://wahyuff81.github.io/open-agentic-web-challenge/check-stock/check_stock --origin https://wahyuff81.github.io/open-agentic-web-challenge/check-token
node skills/agentify-website/scripts/check_partner.mjs https://wahyuff81.github.io/open-agentic-web-challenge/check-token/check_token --origin https://wahyuff81.github.io/open-agentic-web-challenge/check-stock
```

Both must answer OK. If a URL in either site ever changes, update the
partner URL in the other site's `.hocon` (`tools` + `link_labels`) and its
`allowed_peers` in `agent-manifest.json`, then rebuild with
`build_network.mjs` — never hand-edit the generated `.network.json`,
`agent-mcp.json`, `.well-known/*`, or `bridge/` files.

## Rebuilding locally

Needs Node.js 22+. From the goal workspace (where `repo/` holds the cloned
`cognizant-ai-labs/agentic-web`):

```bash
node repo/skills/agentify-website/scripts/build_network.mjs publish/open-agentic-web-challenge/check-token/check_token.hocon --manifest publish/open-agentic-web-challenge/check-token/agent-manifest.json
node repo/skills/agentify-website/scripts/build_network.mjs publish/open-agentic-web-challenge/check-stock/check_stock.hocon --manifest publish/open-agentic-web-challenge/check-stock/agent-manifest.json
node repo/skills/agentify-website/scripts/build_network.mjs publish/open-agentic-web-challenge/check-token/check_token.hocon --manifest publish/open-agentic-web-challenge/check-token/agent-manifest.json --check
node --test "publish/open-agentic-web-challenge/check-token/tests/*.test.mjs"
node --test "publish/open-agentic-web-challenge/check-stock/tests/*.test.mjs"
```

## Devpost submission (still to do)

- Register on Devpost and join the challenge (needed to claim free Mozilla
  Otari credits for the live demo).
- Submit before **11 Jan 2027 23:00 WIB (16:00 UTC)** with: the public Check
  Token URL, this repo URL, a text description, screenshots, and a video
  under 2 minutes of the project running in a browser, explained by the
  entrant himself in his own voice (AI/TTS narration does not count).
- Live chat testing needs an LLM key first (Otari credits after Devpost
  registration, or BYOK entered by the visitor in the site's own settings
  panel).
