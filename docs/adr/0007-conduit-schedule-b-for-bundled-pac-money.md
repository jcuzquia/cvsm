# ADR 0007 — Source pro-Israel money from conduit Schedule B, not candidate Schedule A

**Status**: Accepted — amends [ADR 0005](0005-directional-money-vote-alignment-signal.md) and [ADR 0006](0006-full-career-funding-and-donor-durability.md)

## Context
ADR 0005 attributes pro-Israel money by matching a contribution's `contributor_id` against the pro-Israel PAC list, on the candidate's Schedule A receipts. That works for **AIPAC** — its conduit files earmarked donations under AIPAC's own committee ID — but silently misses most other conduits.

The conduit model: PACs like **JStreetPAC** and **JACPAC** collect individual donations *earmarked* for a candidate and forward them. On the candidate's Schedule A those earmarks land under the **individual donor's** `contributor_id`, not the PAC's. A `contributor_id` query therefore returns **$0** for them. Concretely, for Sen. Slotkin the old method reported the pro-Israel total as **$66,300** and J Street as **$0**, while FEC actually records **$280,120** of J Street conduit money to her — a figure that exactly matches what the advocacy tracker TrackAIPAC publishes.

(Separately, the figure the app showed *before* ADR 0006 — "~$400K" — was not real AIPAC money at all: it came from the `contributor_committee_id` filter, which the API silently ignores, so the query summed the first page of *all* the candidate's receipts. That bug is already fixed; this ADR is about completeness of the now-correct method.)

## Decision
**Collect pro-Israel money from each PAC's own Schedule B disbursements to the member's committees**, replacing the Schedule A `contributor_id` approach for these committees.

- For each pro-Israel PAC ID, page (fully) through `schedule_b?committee_id=<PAC>&recipient_committee_id=<member committees, OR'd>`. The conduit is the authoritative filer of the earmarked money, so this captures the complete bundled stream.
- Classify each disbursement by `disbursement_description`: an `EARMARKED…` / `CONDUIT…` line is **bundled**; anything else is the PAC's own **direct** contribution. Dedupe by `sub_id`. Memo lines are **kept** — they are part of the conduit total (excluding them undercounts and diverges from TrackAIPAC).
- **Corporate-industry** PACs are unchanged: they give from their treasury (no bundling), so the existing single Schedule A `contributor_id` query is both correct and cheaper. Only pro-Israel committees moved to Schedule B.
- **Do not** read pro-Israel committees on *both* schedules — the same dollars appear on each side (e.g. DMFI's $4K shows as a candidate Schedule A ORG receipt *and* the PAC's Schedule B disbursement), so summing would double-count. Schedule B is the single source for pro-Israel.
- Added **JStreetPAC (C00441949)** to the pro-Israel list — the prior list only had J Street's *super PAC* (Action Fund, Schedule E), not the conduit that bundles the contributions.

This reverses ADR 0005's stated preference for candidate-side `contributor_id` matching *for the pro-Israel committees specifically*. It does **not** reintroduce employer-name keyword matching (ADR 0005's false-positive problem): conduit Schedule B is exact, committee-filed, FEC-traceable money, not a name heuristic.

## Considered alternatives
- **Keep Schedule A `contributor_id` only.** Rejected: structurally blind to earmarks filed under the individual donor's ID — it reported $0 of J Street's $280K.
- **Sum Schedule A + Schedule B.** Rejected: double-counts money that appears on both sides of the same transaction.
- **Per-(PAC, cycle) MAX of the two schedules.** Rejected: undercounts a PAC that gives *both* direct treasury money and bundled earmarks in one cycle.
- **Donor-network attribution (full TrackAIPAC parity).** Not pursued: TrackAIPAC's broader headline (~$539K for Slotkin vs our itemized ~$393K) appears to also attribute *individually-given* donations by donor affiliation, which is not derivable from committee filings without a proprietary donor list — and re-opens the false-positive risk ADR 0005 closed. We reproduce the FEC-traceable conduit total and surface TrackAIPAC as an external reference in the UI.

## Consequences
- `funding-sync` gains `fetchProIsraelConduitContributions` (Schedule B, paginated per PAC); `fetchWatchlistCareerContributions` now queries corporate IDs only (`CORPORATE_CONTRIBUTOR_IDS`). The Schedule E IE pass is unchanged.
- Pro-Israel totals jump for chamber-bundled members and now reproduce TrackAIPAC's per-PAC figures (Slotkin: J Street $280,120 ✓, JACPAC $65,816 ✓, DMFI $4,000 ✓; pro-Israel total $66,300 → $392,642). Corporate totals are unchanged.
- Sync does more API calls (one paginated Schedule B sweep per pro-Israel PAC; J Street alone is ~8 pages for a heavily-bundled member), so a full-career sync runs longer under the 54/min throttle. Still bounded and background-only.
- Re-syncing every member is needed for the new pro-Israel figures to appear; only re-synced members carry them until staleness refresh.
