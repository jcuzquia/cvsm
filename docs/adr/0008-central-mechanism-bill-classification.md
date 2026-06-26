# ADR 0008 — Bill classification gates on "central mechanism," not topical relevance

**Status**: Accepted — amends [ADR 0005](0005-directional-money-vote-alignment-signal.md)

## Context
ADR 0005 made the Follow the Money Score directional: each bill is AI-classified `pro`/`anti`/`neutral` per Watchlist Industry, and a vote is favorable if Yea-on-pro or Nay-on-anti. The classifier prompt asked, bluntly, whether passing the bill would **benefit, harm, or not affect** the industry — run by `gpt-4o-mini` against the bill title plus a self-generated one-sentence summary.

This over-counted. The **TAKE IT DOWN Act** — a victim-protection bill criminalizing non-consensual intimate imagery and requiring 48-hour platform takedowns — landed in the `tech` bucket by policy area and got a directional stance, so Nancy Pelosi's Yea registered as a "tech alignment" data point. But the bill's purpose is protecting victims; its cost to tech platforms is an incidental compliance burden, not an industry-money story. The signal was manufacturing alignment from a public-interest vote. The "benefit/harm" test catches any bill that *touches* an industry's costs, and almost every regulation touches some industry's costs.

## Decision
Replace the benefit/harm test with the **Central Mechanism Test**: a bill is `pro`/`anti` for an industry **only when moving that industry's money — its revenue, costs, or market position — is a *central mechanism* of the bill**, not an incidental side effect of a bill whose mechanism is something else. Otherwise `neutral`. `neutral` now means "the industry's money movement is absent or incidental," not merely "off-topic."

Crucially this is **not** a stated-purpose test. Capture votes are usually dressed in public-interest language; gating on rhetorical purpose would drop exactly the votes the app exists to surface. The test is about the bill's *operative mechanism*:
- **NDAA** → countable for `defense` (its mechanism *is* directing defense revenue), even though its headline purpose is "national security."
- **IRA energy title** → countable for `oil-gas` (it subsidizes energy markets), even though its headline purpose is "climate."
- **TAKE IT DOWN** → `neutral` for `tech` (mechanism is victim takedown; tech compliance cost is incidental).

Supporting decisions:
- **Pure AI, no human override.** The verdict stays fully automatic; correctness rests entirely on the prompt and its input. We accept the absence of a guard rail in exchange for zero curation labor.
- **Classify against the CRS summary.** The classifier now reads the official Congress.gov CRS summary (cached on `Bill`), plus title and policy area — not a lossy `gpt-4o-mini` one-liner. This is the main accuracy lever given we keep the weak model.
- **Keep `gpt-4o-mini`.** Cost-driven; the bet is that CRS input + a sharper prompt carry the nuance. Noted as the weakest link.
- **Re-classification via one-off wipe + resync.** Stances are cached and skipped once written, so a prompt change is inert until existing rows are cleared. A script deletes all `BillIndustryStance` rows and re-runs classification. No schema versioning; each prompt iteration is a manual full re-bill.
- **Floor lowered `MIN_COUNTABLE_VOTES` 5 → 4.** The stricter gate resolves more votes to `neutral`, thinning coverage; dropping the floor one notch recovers some rows without admitting the noisiest 3-vote rates.

## Considered alternatives
- **Stated primary-purpose test.** Simple, but drops NDAA/IRA-type bills (purpose: security/climate) — removing the strongest capture signals. Rejected.
- **Materiality threshold (size of dollar effect, ignore intent).** Keeps NDAA but re-admits TAKE IT DOWN if its industry-wide compliance cost is judged "large," reopening subjective per-bill dollar-sizing. Rejected.
- **AI proposes + human override table.** More robust against the next misfire, but adds curation surface. Rejected in favor of pure AI for now.
- **Upgrade to `claude-sonnet-4-6`.** Better nuance on the hard edge cases, but rejected on cost; the model stays the acknowledged weak link.
- **Schema-versioned stances (`classifierVersion`) for automatic re-flow.** Cleaner for repeated prompt iteration, but rejected as over-engineering vs. a one-off wipe script.

## Consequences
- **Coverage drops.** More industries fall below the (now 4) countable-vote floor and read "insufficient voting record." This is the intended, honest outcome — the app no longer infers alignment from incidental-impact votes.
- **Correctness is prompt-bound.** With no human override and the weak model retained, every regression rides on the prompt and CRS input. The drill-down still shows each stance's one-sentence reason, so individual labels remain auditable — that reason is now the only line of defense and should articulate the central-mechanism judgment.
- **Prompt changes require a manual wipe.** Forgetting the resync leaves the corpus on stale stances; there is no version stamp to catch it.
