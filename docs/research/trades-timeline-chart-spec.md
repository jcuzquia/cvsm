# Trades Timeline Chart — Spec

**Status:** locked (grilled 2026-07-16). Buildable; implementation follows.

## What this is

A second, **additive** trades view — the *timing* lens that complements the
already-locked *conflict-flag* lens. Where the flag answers "does this member
trade in industries that fund him" (structural co-occurrence), this chart
answers "did he trade an industry **around the time** he legislated it"
(temporal proximity). Both ship; neither replaces the other.

This reopens what the wayfinder map filed under **Out of scope** ("timing /
temporal correlation of trades against votes"). The destination is redrawn to
include it as a distinct picture.

## The picture (Q1–Q6)

A full-width panel, its own row **below** the Voting Record / Stock Trades row.
For one selected **watchlist industry**:

- **Line (trades):** a **stepped cumulative net-flow line** — BUYs add, SELLs
  subtract — plotted at the **midpoint** of each disclosure band, drawn *inside*
  a lighter **shaded lower→upper envelope**. Steps flat between trades, jumps on
  the trade date (no smoothing — smoothing invents trades). Labeled
  **"net disclosed trading — {Industry}"**, never "position" or "holdings"
  (we don't know starting holdings; a SELL band is a sale size, not a reset).
- **Markers (votes):** vertical reference lines at **`RepresentativeVote.votedAt`**
  for this member's votes on bills tagged with the **same watchlist industry**,
  encoded by **industry stance** (favorable-to-industry vs adverse), bill title
  on hover. Same-industry only — cross-industry timing coincidences are exactly
  the false-positive noise this chart must avoid. No bill-introduction dates.
- **Caption (non-optional):** *"Timing proximity is not evidence of wrongdoing."*
  The feature nudges toward a serious accusation; the honest frame can't be
  buried in a tooltip.

## Axes & filter (Q2, Q8, Q9)

- **Filter axis = watchlist industry** (not GICS). It's the only dimension shared
  by both the trades line and the vote markers, so "filter to Defense" lights up
  defense trades *and* defense votes on one timeline. Cost: trades that don't map
  to a watched industry never appear (they have no comparable bills anyway).
- **x-axis = time, auto-fit** to the earliest visible event (trade or vote) →
  today, per filtered industry, so each industry reframes to its own active span
  and day-level proximity stays legible. A coarse **"This cycle / All"** toggle
  for control; a draggable range **brush is deferred**.
- **Default industry** = the member's **top-funded watchlist industry that also
  has ≥1 mapped trade** — drops straight onto the strongest money↔trade↔vote
  story.
- **Filter UI** = segmented control listing **only** industries where the member
  has a mapped trade *or* a relevant vote; empty industries hidden, not disabled.

## Empty / degenerate states (Q9)

- **No mapped trades in any watched industry → hide the whole panel.** With the
  precision-first mapping this is common; an empty axis reads as broken.
- Trades but no votes → line, no markers (still a trading story).
- Votes but no trades → flat zero line with markers — the **clean** case, worth
  showing (legislated the industry, didn't trade it).
- Senate → renders normally, no placeholder.

## Rendering (Q7)

**Recharts v3** (React 19). `ComposedChart` = `Area` (envelope) +
`Line type="step"` (net-flow) + `ReferenceLine` (vote markers) + `Tooltip`.
Themed to `--sea-ink` / `--lagoon` tokens. One ~120KB dependency accepted;
visx / hand-rolled SVG rejected as reimplementing scale/axis work for no gain.

## Data derivation (Q3–Q5)

- Band → number via **midpoint**; envelope via cumulative **lower** and **upper**
  bounds. `Trade_Size_USD` (lower bound) already in hand; midpoint/upper derived
  from the `BANDS` table in `normalize.ts`.
- Net flow = running sum, midpoint signed by direction. Presented as *net
  disclosed activity*, not portfolio value.

## Hard prerequisite

**Curated ticker→industry mapping** ([wayfinder #4](https://github.com/jcuzquia/cvsm/issues/4))
must populate `StockTrade.watchlistIndustry` first — the filter axis is that
column, currently null (raw ingest). This chart is blocked on it.

## Build order (once #4 lands)

1. `getTradesTimeline({ bioguideId, watchlistIndustry })` server fn — returns
   stepped points `{ date, netMidpoint, netLower, netUpper }` + markers
   `{ votedAt, stance, billTitle }`. **All** votes in the industry, not the
   `getVotes` cap of 20.
2. Install Recharts v3.
3. `TradesTimelineChart` component (full-width row, themed, caption).
4. Segmented industry control — default top-funded-with-trades, hide-when-empty.
5. This-cycle/All toggle.

## Deferred

- Draggable range brush.
- GICS-sector browsing axis (broad "all his tech holdings" view) — rejected for
  v1: no matching vote markers.
- Any *numeric* insider-timing score. This is a visual juxtaposition, not a metric.
