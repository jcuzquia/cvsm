# ADR 0004 — Expand Member scope to both chambers; add Member Selection step

**Status**: Accepted

## Context
The original design limited the app to US House Representatives only. The entry flow resolved an address to a single House member and navigated directly to that member's Dashboard.

Two problems with adding senators to this design: (1) the `Representative` model had no `chamber` field and a `district` field that is meaningless for senators, and (2) since a congressional district maps to exactly one House member, there was never a reason to show a selection step — but with senators added (2 per state), every lookup now returns 3 officials and a selection step becomes necessary.

## Decision
1. Rename the "Representative" concept to **Member** throughout the schema, routes, and glossary. Use Congress.gov's own term, which covers both chambers.
2. Add a `chamber` field (`house` | `senate`) to the Member model. Store senators with `district = 0`.
3. Replace the direct-navigate lookup flow with a **Member Selection** step: after submitting an address, the homepage expands inline to show 3 Member cards (1 House + 2 Senate). The Voter selects one to navigate to the Dashboard.
4. The Dashboard route (`/member/$bioguideId`) is chamber-aware: the Voting Record layer shows a placeholder for senators ("Senate voting record not yet available") until Senate vote sync is implemented.

## Consequences
- Every address lookup now surfaces the voter's full congressional representation — both chambers.
- The Voting Record layer must gate on `chamber === 'house'` to avoid trying to sync from the House Clerk XML feed for senators.
- The `member-lookup.ts` module needs a `findOrSyncSenatorsByState(stateCode)` function alongside the existing `findOrSyncRepresentativeByDistrict`.
- The `lookup-fn.ts` server function return type changes from `{ type: 'found', bioguideId }` to `{ type: 'found', members: MemberCard[] }`.
- Route rename (`/representative/` → `/member/`) breaks any existing hard-coded links, acceptable at this stage of the project.
- Keeping both chambers in one model (vs. separate `Senator` model) is the simpler path for MVP; the `chamber` field carries enough information to branch behavior where needed.
