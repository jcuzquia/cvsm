# Merge Funding Sources and the Follow the Money Score into one card

The Dashboard had two industry-keyed cards: a wide "Funding Sources" card (money, durability, PAC drill-down) and a narrow right-column "Follow the Money" card (alignment % + bills-with-favorability). The narrow column cramped the bills table. We decided to **merge them into a single full-width "Follow the Money" card** rather than move the second card to a tab.

## Why

The cramping was a symptom of duplication, not a layout accident. Both cards are keyed on the **same 7 Watchlist Industries**, and the join is exactly 1:1 by `WATCHLIST_INDUSTRY_LABELS` label (funding stores `industryName = WATCHLIST_INDUSTRY_LABELS[slug]`; the scoring loop iterates the same slugs). Money and Donor Relationship Durability were rendered *identically* in both. The only non-overlapping content was PACs (funding side) and Alignment Rate + bills (score side). Merging removes the redundant second industry list and gives the bills table the full page width it was missing — solving the layout problem by deleting its cause.

## Shape

- One row per industry. **Row headline = Alignment Rate**; career-total money + durability are left-side context. Industries with an alignment verdict sort first (reuse `score-fn`'s verdict-first ordering); insufficient-record industries sink below by entrenchment then career total.
- Expansion is **stacked, money-then-votes**: section 1 "PACs behind this money" (contributor drill-down), section 2 "Votes on this industry's bills" (alignment stats bar + Network Money Deployed + the favorability table). The **career total** shows on the collapsed row; the recency-weighted **Network Money Deployed** lives in the votes section next to "$ per favorable vote", where it is actually used.
- Page: the merged card is a full-width hero at the top, then Voting Record (2 col) | Stock Trades (1 col), then Summary.

## Implementation

`FundingLayer` is the base (it already owns the raw-source grouping, durability, career total, and PAC drill-down); `getScores` is joined client-side by label, leaving both server functions — and their sync polling / stale-recompute — untouched. `VoteDrillDown`, the vote/favorability badges, `AlignmentHeadline`, and the methodology text are reused from `FollowTheMoneyScore`; the standalone `<FollowTheMoneyScore>` is removed from the route. The merged component is renamed `FollowTheMoneyCard`.

## Considered and rejected

- **Move Follow the Money to its own tab/page.** Gives it room but leaves the duplicated industry list in place — papers over the cause.
- **A new server function that joins money + scores server-side.** Reimplements two working data paths (including funding's background sync and scores' stale-recompute) for no user-visible gain.
