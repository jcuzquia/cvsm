# Political Accountability Dashboard — Domain Glossary

## Core Concepts

**Member**
A current member of the US Congress — either a US House Representative or a US Senator. The canonical internal record is seeded from Congress.gov `/members` and carries: Bioguide ID (Congress.gov), FEC Candidate ID (OpenFEC), full name (used for Quiver Quantitative matching), and a `chamber` field (`house` | `senate`). Senators carry `district = 0` (no district); House members carry their district number. Previously called "Representative" — renamed when Senate members were added to scope.

**Voter**
The end user of the app. Enters an address to look up their Members of Congress. No account, no persistence — stateless lookup only.

**Member Selection**
The intermediate UI state shown on the homepage after a successful Address Lookup. Displays a card for each of the 3 resolved Members (1 House + 2 Senate), showing name, party, chamber, photo, and district/state. The Voter clicks one card to navigate to that Member's Dashboard. Selection is session-ephemeral — held in memory only, so back-navigation from a Dashboard restores it without re-entering the address, but it is not a route, not bookmarkable, and cleared on page reload.

**Dashboard**
The per-Member view. Shows the full-width **Follow the Money** card at the top, then the Voting Record and Stock Trades, then the LLM Summary. Computed and cached server-side; displayed to any Voter who selects a Member after an address lookup. For Senate Members, the Voting Record layer shows a placeholder (Senate vote sync is not yet implemented); the Follow the Money card and Stock Trades render normally.

**Influence Layer**
The two data layers that show external influence on a Representative's voting behavior: Funding Sources (OpenFEC — PAC and donor industry money) and Voting Record (Congress.gov — how they actually voted). Together these form the core of the accountability story. Stock Trades are a third influence signal but are deferred to a later phase.

**Trade Flag**
A stock trade disclosure where the traded ticker's GICS sector maps to a Watchlist Industry that also appears in the Representative's top donor industries. Ticker-to-GICS sector is fetched once via Polygon.io at sync time and cached in Postgres in a `ticker_sectors` table. A static table maps GICS sectors to the 7 Watchlist Industries.

**Trading Timeline**
The per-Member, per-Watchlist-Industry timing chart on the Dashboard. Two toggleable lenses over the same industry filter: **Weekly Candles** (**default**) and **Cumulative Net Flow** (signed BUY−SELL line inside a disclosure envelope). Bill events sit on a rail above the plot — never evidence of wrongdoing by themselves. The cycle/all time-window control applies to both lenses.
_Avoid_: trades chart, stock chart, activity chart.

**Weekly Candle**
One **ISO week** (Monday–Sunday, UTC) of mapped same-industry trades, drawn as a candlestick on the cumulative net-flow: **open/close** are the running net-mid before the week's first trade and after its last; the **wick** is the cumulative disclosure-envelope high/low touched that week; the **body** is split by that week's **BUY/SELL activity share** (unsigned disclosure midpoints). Empty weeks draw nothing. Answers “how did cumulative disclosed position move this week, and was the activity mostly buys or sells?”
_Avoid_: weekly volume, weekly bar, trade bubble, Weekly Trade Magnitude.

**Cumulative Net Flow**
The stepped running sum of signed disclosure midpoints (BUY adds, SELL subtracts) for mapped same-industry trades, drawn inside a lower→upper envelope of accumulated disclosure-band uncertainty.
_Avoid_: portfolio value, holdings, P&L.

**Bill Span**
One same-industry bill **this Member voted on**, shown on the Trading Timeline event rail as an **intro→vote mini-candle** (`Bill.introducedAt` → `votedAt`, colored by Favorability). When many votes land on the same screen position they **cluster into a count chip**; hover lists the bills. Default filter: spans that overlap **±45 days of a mapped trade** — all voted bills remain available via "All". Chamber-wide bills the Member never voted on are out of scope.
_Avoid_: bill marker, vote line, bill event dots.

**Donor Industry**
An industry category assigned to a campaign contribution using the OpenSecrets bulk taxonomy (CC-licensed, attribution required: "Data provided by OpenSecrets.org"). The 7 Watchlist Industries are a subset of the full OpenSecrets taxonomy. Raw FEC contribution records are joined to OpenSecrets industry codes in Postgres to produce readable industry labels.

**Follow the Money Score**
The headline per-Member, per-Watchlist-Industry signal answering the app's core question: *is industry money plausibly swaying this Member's votes?* It juxtaposes two things — how the Member voted on bills relevant to the industry (the Alignment Rate) and how much money the industry deployed around their seat (the Network Money Deployed). It is a **directional** signal: a Member who votes the industry's way *and* takes its money scores as the strongest pattern. The headline is **not** a funding-magnitude number — money alone, with no supporting voting record, does not produce a strong score; it produces "insufficient voting record." Always accompanied by a methodology tooltip. Never uses the word "corrupt." Surfaced in the **Follow the Money** card (the term now names the whole donor→PAC→vote flow, not a standalone scoring card): the Alignment Rate is each industry row's headline, and the former standalone "Funding Sources" card is no longer a peer layer but the money context on that row (career total + Donor Relationship Durability) and its PAC drill-down. Previously defined as a 0–100 funding-engagement magnitude score (money amplified by vote *count*, direction-blind); that definition was retired because a Member could score 100/100 from money alone with zero relevant votes, which misled readers into seeing an alignment verdict where none existed.

**Alignment Rate**
The directional core of the Follow the Money Score, per Member per Watchlist Industry. Each bill is classified by AI as `pro`, `anti`, or `neutral` for the industry under the **Central Mechanism Test** (see Countable Vote); the result is stored in `BillIndustryStance`. A vote is **Favorable** if the Member voted Yea on a "pro" bill or Nay on an "anti" bill. The per-vote attribute (Favorable / Unfavorable / Neutral) is **Favorability** — the word "Alignment" is reserved for the aggregate (the Alignment Rate), so the drill-down vote table labels its per-vote column "Favorability", not "Alignment". The rate = favorable ÷ Countable Votes. Always displayed with its denominator ("8 of 11 favorable") so sample size is visible. Only shown when the Member has at least a minimum number of Countable Votes for the industry (floor: 4); below the floor the row reads "insufficient voting record" and shows money context only. Paired with a **$ per favorable vote** figure (Network Money Deployed ÷ favorable votes) — the "what the industry paid per vote it got" callout.

**Countable Vote**
A vote that can carry directional meaning for an industry: the bill is classified `pro` or `anti` (not `neutral`) for that industry, and the Member actually voted Yea or Nay (abstentions excluded). A bill is `pro`/`anti` **only when moving that industry's money — its revenue, costs, or market position — is a *central mechanism* of the bill** (the **Central Mechanism Test**), not an incidental side effect of a bill whose mechanism is something else. This is deliberately *not* a stated-purpose test: the NDAA's mechanism is directing defense revenue, so it is countable for `defense` even though its headline purpose is "national security"; the TAKE IT DOWN Act's mechanism is victim takedown and its compliance cost on tech platforms is incidental, so it is `neutral` for `tech` despite being topically tech. `neutral` therefore means "the industry's money movement is absent or incidental," not merely "off-topic." Neutral bills and procedural votes are visible in the drill-down but do not enter the Alignment Rate. The denominator of the Alignment Rate.

**Abnormal Alignment (Phase 2)**
The future cross-rep version of the signal: a Member's Favorable rate compared against the baseline rate of Members who did *not* take that industry's money. The gap isolates money as the variable and is what lets the app honestly call a voting pattern "abnormal." Not yet built — it requires the full Vote Corpus across the chamber. The current Alignment Rate is a within-Member proxy until this exists.

**Watchlist Industries**
The 7 donor industry categories flagged for alignment scoring: defense, pharma, oil & gas, finance/banking, tech, pro-Israel PACs, real estate. Each is a curated allowlist of FEC committee IDs (the top organized PACs per industry), matched on a contribution's `contributor_id` — not employer-name keyword matching, which was retired for producing false positives. "Pro-Israel PACs" replaces the former "foreign-interest PACs" bucket and covers the modern pro-Israel PAC core (AIPAC PAC, United Democracy Project, DMFI, Pro-Israel America, NORPAC, RJC, J Street, etc.).

**Funding Lookback Window**
The span of election cycles over which a Member's industry money is collected: **the Member's entire FEC career**. Industry influence persists past the cycle it was given in, and a *durable, multi-cycle donor relationship* — not a single cycle's dollar total — is the core capture signal (see Donor Relationship Durability). Full career became the practical default once collection stopped scaling with how much a candidate raised: instead of paging the candidate's entire receipt stream per cycle, the sync OR's every watchlist PAC committee ID as `contributor_id` filters in one Schedule A query with no cycle filter (the API honors `contributor_id` server-side, unlike `contributor_committee_id`), returning only watchlist money across all history in a handful of calls. The earlier "rolling 8-year window" was abandoned because (a) it truncated exactly the long relationships that signal capture and (b) the efficiency objection that motivated it disappeared. The *scoring* money input (Network Money Deployed) may still weight toward recent cycles to stay commensurate with the current-Congress vote record; the *funding view* shows the full career.

**Donor Relationship Durability**
A money-only signal capturing how *persistently* an industry has funded a Member — the heart of the "career politician tracks donor opinion, not public opinion" thesis. Measured per Member per Watchlist Industry from the full-career funding rows: **active cycles** (count of cycles with organized money), **longest / current streak** (consecutive cycles funded), **career total**, and **per-cycle average**. Deliberately divides by *nothing vote-related*, so it sidesteps the mismatch between full-career money and a current-Congress vote corpus. It is immune to tenure inflation in a way raw career dollars are not: a freshman cannot score high no matter the amount, and a large but recent surge (e.g. Graham's pro-Israel money: $752K but only a 2-cycle streak) reads as less *entrenched* than a smaller, unbroken relationship (e.g. Graham's tech money: $204K across 9 consecutive cycles, 2010–2026).

**Network Money Deployed**
The total money an industry deployed around a Member's seat — the denominator of the "$ per favorable vote" figure. Itemized into three streams that are always shown separately so the app never implies a Member personally pocketed money they couldn't refuse: (1) **direct** hard-money contributions the campaign received; (2) **bundled/conduit** money — earmarked individual contributions routed through a conduit PAC (e.g. AIPAC); (3) **supportive independent expenditures** — outside spending *for* the Member. Replaces the older "Funding Exposure" magnitude figure as the money input to the influence signal. Supersedes the prior rule that independent expenditures do not count — for an *influence* signal, money the industry spent to keep a Member in office is part of the deployed total, even though the Member cannot legally refuse it.

**Pro-Israel PAC Contribution**
A contribution attributed to a pro-Israel PAC by matching a Schedule A receipt's `contributor_id` against the Pro-Israel PAC Network list. One of the three streams in Network Money Deployed. AIPAC's main PAC (`C00797670`) operates as a *conduit*: it bundles earmarked individual donations, which appear as individual-entity receipts carrying AIPAC's `contributor_id` — counted as the bundled stream (committee-entity receipts are the direct stream). Receipts must be paged through and matched in code: the FEC `contributor_committee_id` *filter* is silently ignored by the API (it returns the candidate's full receipt set regardless), so it must never be used.

**Pro-Israel Independent Expenditure**
Money spent *on behalf of* a candidate by a pro-Israel outside group (e.g. AIPAC's super PAC "United Democracy Project") without coordination with the campaign (FEC Schedule E). The candidate cannot legally refuse or return it. Displayed as its own line, never merged into direct contributions. Counts toward Network Money Deployed (the supportive-IE stream) — a change from the prior funding-magnitude score, which excluded it.

**Pro-Israel PAC Network**
The curated list of FEC committee IDs for the major modern pro-Israel PACs, maintained in `src/lib/pro-israel-pacs.ts` — every ID verified against the live OpenFEC committee API. Core entries: AIPAC PAC (`C00797670`), United Democracy Project (`C00799031`, super PAC / IEs), DMFI PAC, Pro-Israel America PAC, NORPAC, Republican Jewish Coalition PAC, JACPAC, J Street Action Fund. The list was rebuilt from scratch after the original was found to be almost entirely fabricated (its "~50 affiliate PACs" were random committee IDs — the DCCC, the DNC, candidate committees — with invented names, and it lacked AIPAC's actual PAC). AIPAC's pre-2021 "stealth" local-PAC network is omitted as largely defunct. With this fix, a representative's pro-Israel total tracks closely to TrackAIPAC's published figure (e.g. Randy Fine: ~$540K computed vs. TrackAIPAC's $517K).

**Prominent Member**
One of the top 100 Members ranked by: (1) full committee chairs, (2) ranking minority members, (3) subcommittee chairs, (4) years of service descending — all derived from Congress.gov `/members` and `/committees` endpoints. This ranking determines which Members get LLM Summaries pre-generated at launch vs. on-demand. Previously called "Prominent Representative."

**LLM Summary**
A pre-generated, plain-English per-Representative summary following a strict 4-section template (bills sponsored, donor industries, stock trades, neutral pattern statement). Generated via the Vercel AI SDK `streamObject` call against `claude-sonnet-4-6`, returning a typed Zod-validated object with one field per section. Cached in Postgres. Staleness detected by comparing `generated_at` against `last_synced_at` per data type per Representative. For Prominent Representatives, pre-generated at launch. For remaining Representatives, generated on first Dashboard request — data layers render immediately while the summary streams in via Suspense.

**Bill Summary**
A one-sentence plain-English description of a bill, generated via `generateText` (Vercel AI SDK) at vote sync time and stored in the `bills` table. Not streamed — pre-generated and cached. Used in the Voting Record layer (Layer 2) to make each vote readable without legislative jargon.

**Bill Mechanism Profile**
An industry-agnostic, structured artifact extracted once per bill and cached on `Bill`, holding the raw material for the Central Mechanism Test: the bill's **operative mechanisms** (the concrete levers it pulls), each tagged **central** or **incidental**, and for each the **economic effect** (whose revenue/costs/market position moves, and in which direction) plus any **foreign-policy-agenda effect**. It deliberately never names a Watchlist Industry — it describes the bill's effect on the world in plain economic/policy terms; mapping those effects onto the 7 buckets is a separate downstream step. Purpose: do the subtle Central-Mechanism reading *once*, so the per-industry stance becomes a near-lookup, and so a new Watchlist Industry can be added without re-reading any bill.
_Avoid_: preprocessing summary, bill fact sheet.

**Vote Corpus**
The deep, complete set of roll-call votes for the current Congress, AI-classified per Watchlist Industry, that the Alignment Rate is computed from. Distinct from the shallow "recent 20 votes" that the Voting Record layer originally synced on page load — that depth is far too thin to judge alignment (after narrowing to one industry it leaves 1–3 votes). Filled by a **roll-indexed eager backfill**: the House Clerk feed is roll-indexed (each roll-call XML lists every member's vote), so one pass over the ~600–900 rolls of a Congress builds the corpus for the **entire House at once** — per-member fetching is unnecessary. The Senate is backfilled per-member via GovTrack (~100 members; its feed is not roll-indexed). AI classification runs once per unique bill (a few hundred), not per vote. The same corpus is the prerequisite for Abnormal Alignment (Phase 2).

**Sync Run**
One operator-triggered execution of a batch backfill script (`corpus:build`, `resync-funding`, `reclassify-stances`) — a manual, often long-running, often backgrounded job that populates or rebuilds cached data in bulk. Distinct from a **Data Sync Job**, which is the on-demand, staleness-gated refresh that fires inside a server function during a page view. A Sync Run's progress is the thing the operator wants observable while it runs.
_Avoid_: sync (ambiguous — could mean either), job, batch.

**Data Sync Jobs**
Tiered background jobs that keep cached data fresh. Triggered on-demand inside server functions (staleness check on `last_synced_*_at`). Distinct from a **Sync Run** (the operator-triggered batch backfill). Vote sync uses the House Clerk public XML feed (`clerk.house.gov/evs/{year}/roll{n}.xml`) — Congress.gov API v3 has no member votes endpoint. Funding sync uses FEC Schedule A (`contributor_type: committee`) with keyword-matching for most watchlist industries; pro-Israel PAC contributions use committee ID lookup against the static Pro-Israel PAC Network list instead of keyword matching. Pro-Israel independent expenditures are fetched separately from FEC Schedule E. Bill enrichment (title, policy area) uses Congress.gov `/bill/{congress}/{type}/{number}`.

**Staleness Threshold**
Votes: re-sync if `lastSyncedVotesAt` is older than 24 hours. Funding: re-sync if `lastSyncedFinanceAt` is older than 7 days (FEC data changes slowly).

**Address Lookup**
The entry point flow. Accepts a full street address (preferred) or zip code. Resolves to a congressional district via the US Census Bureau geocoding API (Google Civic Information API was deprecated in 2024). The result is a **Member Selection** — a list of 3 Members: the 1 House Representative for the resolved district, plus the 2 US Senators for the resolved state. The Voter selects one Member to view their Dashboard. If a bare zip code spans multiple districts, the UI prompts for a full street address.
