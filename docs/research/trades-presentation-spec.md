# Stock Trades — conflict-signal presentation spec

Prototype asset for [Spec the conflict-signal presentation](https://github.com/jcuzquia/cvsm/issues/6). Reacted to via mockups; chosen design below. Throwaway reference for the build, not shipped code.

## Layout context

The member dashboard is a grid: **Follow the Money** full-width at top, then **Voting Record** (2/3) beside **Stock Trades** (narrow 1/3 column), then the Summary. The Trades layer is a narrow panel — the design keeps rows compact.

## Chosen design — cross-linked, neutral tone

```
FOLLOW THE MONEY                       (full width, top)
 Defense    $124k  ▓▓▓▓▓░  aligned 78%   ⚑ also trades this
 Pharma      $61k  ▓▓▓░░░  aligned 64%
 Oil & Gas   $22k  ▓░░░░░  aligned 51%   ⚑ also trades this
──────────────────────────────────────────────────────────
STOCK TRADES                           (narrow 1/3 column)
 ⚑ 2 flagged — overlap with donor industries
 ─────────────────────────────────────────
 ⚑ [BUY]  RTX    Defense     $15k–50k · Mar 3
 ⚑ [SELL] XOM    Oil & Gas   $1k–15k  · Feb 2
   [BUY]  AAPL   Tech        $1k–15k  · Jan 9
   [BUY]  KO     Beverages   $1k–15k  · Jan 5
```

### 1. Cross-link into the Follow the Money card
Each watchlist-industry row in the FtM card where the member has ≥1 flagged trade gets a neutral **"⚑ also trades this"** marker. This states both halves of the co-occurrence — *takes the money* and *trades the industry* — in the one place the money is already shown.
- **Data dependency:** the FtM card needs the set of industries the member has flagged trades in. That's the same read-time overlap `getTrades` computes (per the sync decision) — expose it to the FtM view too.
- **Tone:** factual "also trades this", **not** "CONFLICT". Matches the app's house style (the LLM Summary "draws no conclusions").

### 2. Trades panel
- **Order:** flagged (⚑) trades first, then by `tradeDate` desc. Nothing hidden (drop-nothing, among equities).
- **Summary line:** when `flaggedCount > 0`, the existing amber note — "⚑ N flagged — overlap with donor industries".
- **Row:** `[BUY|SELL] TICKER · industry-label · amountRange · date`, ⚑ on flagged rows. Industry label = `watchlistIndustry` label when mapped, else raw sector / omitted.
- **Drop the "Filing ↗" link** — Quiver provides no disclosure URL (from the Quiver research). Re-add only if official House/Senate eFD URLs are sourced later (fog).

### 3. States
- **Empty:** "No STOCK Act disclosures on record." (`lastSyncedTradesAt` is stamped even for zero-trade members, so this means *checked, none* — not *never synced*.)
- **Senate:** renders **normally** — Quiver covers the Senate, so unlike the Voting Record layer there is **no** Senate placeholder.
- **Loading:** existing skeleton rows.
- **Subtitle:** drop "last 12 months" (the batch stores full history) — e.g. just "STOCK Act disclosures", optionally "as of {lastSyncedTradesAt}".
