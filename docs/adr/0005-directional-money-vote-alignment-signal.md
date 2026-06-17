# ADR 0005 — Follow the Money Score becomes a directional money-vs-vote signal

**Status**: Accepted — amends [ADR 0003](0003-static-mapping-for-follow-the-money-score.md)

## Context
The Follow the Money Score was originally a *funding-magnitude* number: weighted industry money amplified by vote *count*, direction-blind (ADR 0003). A 0–100 per Member per Watchlist Industry. In practice this misled readers: a Member could show "Pro-Israel PACs 100/100" purely from money with **zero** relevant votes (or one neutral one), which reads as a voting verdict the math never made. The app's actual purpose is the opposite — to surface whether industry money may be *swaying votes*. That requires a directional metric, not a magnitude one.

## Decision
Redefine the Follow the Money Score as a **directional within-Member signal** that juxtaposes how a Member voted on industry-relevant bills (the **Alignment Rate** = favorable ÷ countable votes) against the **total money the industry deployed** around their seat. Direction comes from AI classification of each bill as `pro`/`anti`/`neutral` for an industry (`BillIndustryStance`); a vote is favorable if Yea-on-pro or Nay-on-anti. The alignment-centric view replaces the funding-magnitude 0–100 as the headline; raw money becomes itemized context.

Supporting decisions:
- **Money = total network deployed**, itemized into direct / bundled-conduit / supportive-IE. Independent expenditures now count (they didn't before) because for an *influence* signal, money the industry spent to keep a Member in office is part of the deployed total. Conduit/bundled money (e.g. AIPAC) must be deduped of Schedule A memo-entry double-counting.
- **Honesty gate**: an Alignment Rate is shown only with ≥5 countable votes for the industry; below that the row reads "insufficient voting record" and shows money context only. The denominator ("8 of 11 favorable") is always visible.
- **Vote Corpus via a roll-indexed eager backfill**: the metric needs the full current-Congress voting record, not the shallow ~20 recent votes synced on page load. The House Clerk feed is *roll-indexed* — each roll-call XML lists every member's vote — so one pass over the ~600–900 rolls of a Congress (~one fetch each) builds the corpus for the **entire chamber** at once; per-member fetching is unnecessary. The Senate stays per-member via GovTrack (only ~100 members; its feed is not roll-indexed). AI bill classification runs once per unique *bill* (a few hundred), not per vote.

## Considered alternatives
- **Keep funding-magnitude as headline, fix only the wording.** Rejected: the number itself is the problem — it looks like an alignment verdict regardless of label.
- **Cross-rep "abnormal vs peers" baseline now.** This is the statistically honest version of "abnormal" (compare a funded Member's favorable rate against unfunded Members'). Deferred to **Phase 2 (Abnormal Alignment)** because it requires a chamber-wide Vote Corpus we don't yet have. The within-Member rate ships first as a transparent proxy.
- **Fold alignment into a single blended 0–100 index.** Rejected: blending hides which factor drives it and swings wildly on tiny vote counts.
- **Lazy-but-deep corpus (backfill per Member on first visit).** Initially chosen, then reversed: it assumed per-Member fetching, but the House Clerk feed is roll-indexed, so a single chamber-wide pass is cheaper than fetching each Member separately and re-reading the same roll XMLs. Eager roll-indexed backfill wins.

## Consequences
- **Reintroduces LLM classification that ADR 0003 deliberately rejected.** ADR 0003 chose a static policy-area→industry mapping for determinism and full auditability, and that mapping **still stands** — it determines which bills are *relevant* to an industry. ADR 0005 adds an LLM layer *on top* that determines bill *direction* (pro/anti/neutral), which a static table cannot do. The cost is non-determinism: a bill's stance can change if reclassified. We mitigate by caching each stance + a one-sentence reason in `BillIndustryStance` (stable once written) and showing the reason in the drill-down so every favorable/unfavorable label is individually auditable. We accept that direction cannot be both nuanced and deterministic, and the product needs nuance.
- The `followTheMoneyScores` table and `computeScoresForRepresentative` are reworked from magnitude to alignment; `funding-sync` gains conduit dedupe and folds supportive IE into the deployed total.
- Performance shifts from lazy/shallow to a background corpus job; page render must tolerate a partially-filled corpus.
- Recency weighting (current cycle 1.0, previous 0.5) carries over for the money figure.
