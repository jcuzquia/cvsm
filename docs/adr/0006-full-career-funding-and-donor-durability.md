# ADR 0006 — Full-career funding collection and the Donor Relationship Durability signal

**Status**: Accepted — amends [ADR 0005](0005-directional-money-vote-alignment-signal.md)

## Context
The funding side of the Follow the Money Score collected only the most recent cycle or two of industry PAC money. That undercounts the thing the app exists to surface: many incumbents are career politicians whose votes track a *durable, multi-decade donor relationship*, not current-cycle dollars. A single-cycle (or even 8-year) snapshot truncates exactly the long relationships that signal capture.

The obvious fix — collect more cycles — was blocked by cost. The old collector paged the candidate's *entire Schedule A receipt stream* per cycle and matched `contributor_id` in code, because the `contributor_committee_id` *filter* is silently ignored by the API. For a senator who raised $100M+/cycle that is thousands of pages, it degrades under the ~60 req/min rate limit, and it silently drops the deep rows where smaller PAC gifts sit (it was undercounting oil money *within* a cycle — Graham 2020 read $21.5K when the true figure is $35K).

## Decision
**1. Collect each Member's entire FEC career in one efficient query.** Empirically, the API *does* honor `contributor_id` as a server-side filter (only the `…_committee_id` variant is ignored), and it accepts repeated values as OR and works with no cycle filter. So the sync now issues a single Schedule A query with **every watchlist PAC committee ID OR'd as `contributor_id`, no cycle filter**, returning *only* watchlist money across all history — a few hundred rows even for a 20-year incumbent, in a handful of calls instead of thousands. Each receipt is classified by `contributor_id` → industry and split into direct (committee entity) vs bundled (individual entity, e.g. AIPAC conduit earmarks). The cost now scales with *watchlist money received*, not with *how much the candidate raised*.

**2. Lead the funding view with a money-only Donor Relationship Durability signal.** Per Member per Watchlist Industry, computed from the full-career rows: **active cycles**, **longest / current streak** of consecutive funded cycles, **career total**, and **per-cycle average**. 4+ consecutive cycles (8+ years) is surfaced as "entrenched." Durability divides by *nothing vote-related*, so it does not inherit the mismatch between full-career money and a current-Congress vote corpus.

**3. Make all FEC calls rate-limit-safe.** A single spacing gate (~1.1s apart ≈ 54/min, under the 60/min cap) plus retry-on-429/5xx with backoff, replacing the `if (!res.ok) break` that silently dropped data under throttling.

## Considered alternatives
- **Rolling 8-year (4-cycle) window.** Briefly adopted (flat-weighted, to reach any sitting senator's seating election) and then abandoned in the same session: it still truncated the long relationships that matter, and the efficiency objection that justified bounding the window evaporated once the `contributor_id` OR-query made full career cheap.
- **Raw career-dollar total as the headline.** Rejected: it inflates with tenure, so a 20-year incumbent looks "dirtier" than a freshman purely from longevity, and a large *recent* surge (Graham pro-Israel: $752K, 2-cycle streak) would outrank a smaller *entrenched* relationship (Graham tech: $204K, 9-cycle unbroken streak) — the opposite of the signal we want. Raw total is kept visible as context; durability is the lead.
- **Reproduce OpenSecrets' "industry" headline (PAC + individual-by-employer).** Rejected: it requires a proprietary employer→industry crosswalk we don't have and infeasible per-receipt API volume, and it re-opens the false-positive matching ADR 0005 closed. We measure *organized PAC money* and say so.
- **Match money to votes via a $/favorable-vote ratio over the full career.** Rejected for the durability signal specifically: career money over a current-Congress vote count is an incoherent ratio. Durability is deliberately money-only.

## Consequences
- `funding-sync` is rewritten around one `fetchWatchlistCareerContributions` (unified corporate + pro-Israel, full career) plus a career-wide Schedule E pass; it now wipes-and-replaces a Member's funding rows rather than upserting per cycle, since the cycle set is open-ended.
- The **funding view shows full career**; the **score's money input may still weight toward recent cycles** to stay commensurate with the current-Congress vote record (ADR 0005's recency weighting). The two views intentionally differ — this divergence is recorded in CONTEXT.md ("Funding Lookback Window").
- Re-syncing every Member is needed for full-career data to appear; only re-synced Members carry it until staleness refresh. Each full-career sync is ~80s under the throttle.
- Wiring durability into the *score* headline (not just the funding tab) is deferred.
