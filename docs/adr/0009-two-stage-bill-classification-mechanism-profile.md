# ADR 0009 — Split bill classification into extract-then-map over an industry-agnostic Mechanism Profile

**Status**: Accepted — amends [ADR 0008](0008-central-mechanism-bill-classification.md)

## Context
ADR 0008 runs the Central Mechanism Test as **N calls per bill** — one `gpt-4o-mini` call per candidate Watchlist Industry, each re-reading the CRS summary and re-deriving the bill's mechanism from scratch, gated by a static policy-area prefilter. ADR 0008 named the weak model "the acknowledged weak link" but rejected upgrading on cost, precisely *because* the subtle judgment ran N times per bill. Two failure modes followed from that shape: the subtle central/incidental reading happened repeatedly and inconsistently, and the static policy-area prefilter dropped bills whose mechanism touches an industry outside their stated policy area (the NDAA-is-defense / IRA-is-oil-gas coverage gap).

## Decision
Split classification into two stages around a cached, **industry-agnostic Bill Mechanism Profile** (see CONTEXT.md).

1. **Stage 1 — extract (once per bill).** Read the CRS summary (title + policy area fallback) and emit a structured `mechanismProfile` (JSON column on `Bill`): the bill's **operative mechanisms** each tagged **central** or **incidental**, their **economic effects** (whose revenue/costs/market position moves, and direction), and a separate first-class **`foreignPolicyAgenda`** field. The profile never names a Watchlist Industry.
2. **Stage 2 — map (once per bill).** One combined `generateObject` call takes the profile + all 7 bucket definitions and emits a `pro`/`anti`/`neutral` stance + reason for every nominated bucket. Each bucket is routed to its lens: the 6 commercial buckets read the economic-effects dimension via the Central Mechanism Test; `pro-israel-pacs` reads the `foreignPolicyAgenda` dimension via the Policy-Alignment Test.

Supporting decisions:
- **Upgrade the model to `gpt-5-mini`, for both stages; drop `gpt-4o-mini`.** The accuracy lever ADR 0008 wanted but couldn't afford — now affordable because the subtle work runs **once** per bill, not N times.
- **Retire the static policy-area prefilter.** The profile nominates which sectors are moved, so coverage no longer depends on a keyword map. This is the fix for the NDAA/IRA coverage gap.
- **Two independent invalidation levels, still no version stamp.** Two cache layers now exist (profile on `Bill`, stances in `BillIndustryStance`). Default reclassify wipes stances only and reuses cached profiles (cheap); a `--profiles` flag also rebuilds profiles (full re-read). Consistent with ADR 0008's rejection of a `classifierVersion` stamp.
- **The profile is strictly industry-agnostic.** Adding an 8th Watchlist Industry re-runs stage 2 only — **zero bills re-read**.

## Considered alternatives
- **Keep everything on one model, treat the profile as a pure structural win.** Rejected — the accuracy goal was the whole point, and running the subtle judgment once makes the upgrade cheap.
- **Keep the per-industry loop, feed it the profile.** Smaller diff and preserves resumable per-industry skipping, but keeps the static policy-area prefilter as gatekeeper — i.e. keeps the coverage gap. Rejected.
- **Let the profile name the 7 buckets directly.** One fewer mapping layer, but re-couples extraction to the bucket list and forces a full bill re-read whenever a bucket is added or tuned. Rejected in favor of an industry-agnostic profile.
- **Add a `classifierVersion` stamp with the split.** Cleaner against silently-stale layers, but rejected to preserve ADR 0008's manual-wipe philosophy.
- **Force pro-Israel through the same economic-effects channel.** Rejected — it degrades a foreign-policy-agenda signal into commercial-impact reasoning; the agenda gets a dedicated profile field.

## Consequences
- **Correctness is still prompt-bound, but the subtlety is concentrated in one auditable artifact.** The profile is inspectable per bill, and each stance still carries its one-sentence reason.
- **Coverage improves and is no longer gated by policy area** — the intended win, at the cost of stage 2 now considering all 7 buckets per bill.
- **Two cache layers mean two ways to leave stale data.** Without a version stamp, forgetting which layer a prompt change touched can leave the corpus on stale profiles or stale stances — the same class of risk ADR 0008 accepted, now doubled.
