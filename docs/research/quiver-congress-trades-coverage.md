# Quiver Quantitative — congressional trades coverage & retrieval

Research asset for [Verify Quiver coverage for House and Senate](https://github.com/jcuzquia/cvsm/issues/3). Findings are **empirical** — hit against the live API with our `QUIVER_API_KEY` on 2026-07-15, not from docs.

## Headline

**Quiver covers both chambers.** The House + Senate commitment holds.

- Live feed sample (1000 most recent): **500 "Representatives" / 500 "Senate"**.
- Bulk endpoint: **114,249 trades, 342 distinct members**, history back to ~2013, with an explicit `Chamber` field.
- Every record carries **`BioGuideID`** — a direct join key to `Representative.bioguideId`. No name-matching needed (CONTEXT.md's note about "full name used for Quiver matching" is obsolete — match on BioGuideID).

## ⚠️ The scaffolded retrieval path is broken

`quiver-api.ts` calls `GET /beta/historical/congresstrading/{bioguideId}`. That path slot is a **ticker**, not a member id, so passing a BioGuideID returns `200` with an **empty array** (silent failure — verified for Pelosi `P000197` and Tuberville `T000278`, both count 0). `fetchHouseTrades(bioguideId)`'s historical branch has never returned data. The live branch (no arg) does work.

## Working retrieval options (input to the sync ticket)

| Endpoint | Returns | Best for |
|---|---|---|
| `GET /beta/bulk/congresstrading` | **All 114k trades**, all members, full history, `BioGuideID` + `Chamber` + `District` + `State` | **Batch backfill** — fetch once, group by BioGuideID |
| `GET /beta/live/congresstrading` | ~1000 most recent, both chambers | Incremental freshness. **Paging params are ignored** — it's just "recent N" |
| `GET /beta/historical/congresstrading/{ticker}` | Full history for one ticker (e.g. AAPL → 1101 rows, 2013→2026), incl. `BioGuideID` | Per-ticker, not per-member — not useful for our sync |

The bulk endpoint responds `200` on our key (no separate paid tier hit). Note it uses **different field names** than live/historical: `Traded` (not TransactionDate), `Trade_Size_USD`, `Name`, `Filed`, `Chamber` (values `House`/`Senate`).

## Field mapping — Quiver → `StockTrade`

| `StockTrade` | Quiver (live/historical) | Quiver (bulk) | Notes |
|---|---|---|---|
| representative | `BioGuideID` | `BioGuideID` | join to `Representative.bioguideId` |
| ticker | `Ticker` | `Ticker` | **filter by `TickerType` first** (see below) |
| direction | `Transaction` | `Transaction` | `Purchase`→BUY; `Sale` / `Sale (Partial)` / `Sale (Full)`→SELL; `Exchange` (rare, 644/114k) is neither. Case varies (`SALE`/`PURCHASE`) — normalize |
| tradeDate | `TransactionDate` | `Traded` | |
| amountRange | `Range` | derive from `Trade_Size_USD` | e.g. `"$1,001 - $15,000"`; some open-ended (`"$15,001"` = $15,001+) |
| (chamber) | `House` (`Representatives`/`Senate`) | `Chamber` (`House`/`Senate`) | discriminator |
| disclosureUrl | — | — | **Not provided by Quiver.** No `Link`/URL field in any response |

## Two facts that feed other tickets

1. **`disclosureUrl` can't be populated from Quiver** → the `TradesLayer` "Filing ↗" link has no source. Input to [Spec the conflict-signal presentation](https://github.com/jcuzquia/cvsm/issues/6): drop the link, or find disclosure URLs elsewhere (official House/Senate eFD).
2. **`TickerType` is mostly non-equity** — of 114k bulk rows, only `ST`/`Stock` (~44k) are real tradeable equities; the rest are `None` (69k), `GS` (treasuries, e.g. `"3.MONTH, MATURE"`), `Corporate Bond`, `Cryptocurrency`, options, etc. These can't map to a watchlist industry and shouldn't flag. Input to [Decide ticker to watchlist-industry mapping approach](https://github.com/jcuzquia/cvsm/issues/4): filter to `ST`/`Stock` before attempting a sector lookup.
