# Political Accountability Dashboard — Domain Glossary

## Core Concepts

**Member**
A current member of the US Congress — either a US House Representative or a US Senator. The canonical internal record is seeded from Congress.gov `/members` and carries: Bioguide ID (Congress.gov), FEC Candidate ID (OpenFEC), full name (used for Quiver Quantitative matching), and a `chamber` field (`house` | `senate`). Senators carry `district = 0` (no district); House members carry their district number. Previously called "Representative" — renamed when Senate members were added to scope.

**Voter**
The end user of the app. Enters an address to look up their Members of Congress. No account, no persistence — stateless lookup only.

**Member Selection**
The intermediate UI state shown on the homepage after a successful Address Lookup. Displays a card for each of the 3 resolved Members (1 House + 2 Senate), showing name, party, chamber, photo, and district/state. The Voter clicks one card to navigate to that Member's Dashboard. Selection is ephemeral — not a route, not bookmarkable.

**Dashboard**
The per-Member view. Shows three data layers: Funding Sources, Voting Record, and Stock Trades, plus the Follow the Money Score and LLM Summary. Computed and cached server-side; displayed to any Voter who selects a Member after an address lookup. For Senate Members, the Voting Record layer shows a placeholder (Senate vote sync is not yet implemented); Funding and Stock Trades render normally.

**Influence Layer**
The two data layers that show external influence on a Representative's voting behavior: Funding Sources (OpenFEC — PAC and donor industry money) and Voting Record (Congress.gov — how they actually voted). Together these form the core of the accountability story. Stock Trades are a third influence signal but are deferred to a later phase.

**Trade Flag**
A stock trade disclosure where the traded ticker's GICS sector maps to a Watchlist Industry that also appears in the Representative's top donor industries. Ticker-to-GICS sector is fetched once via Polygon.io at sync time and cached in Postgres in a `ticker_sectors` table. A static table maps GICS sectors to the 7 Watchlist Industries.

**Donor Industry**
An industry category assigned to a campaign contribution using the OpenSecrets bulk taxonomy (CC-licensed, attribution required: "Data provided by OpenSecrets.org"). The 7 Watchlist Industries are a subset of the full OpenSecrets taxonomy. Raw FEC contribution records are joined to OpenSecrets industry codes in Postgres to produce readable industry labels.

**Follow the Money Score**
A 0–100 alignment score per Representative, broken down by Watchlist Industry. Calculated by mapping votes to donor industries via a static Congress.gov policy area → Watchlist Industry table. Recency-weighted using election cycle steps: current cycle = 1.0, previous cycle = 0.5, older = excluded. Always accompanied by a methodology tooltip explaining the methodology in plain English. Never uses the word "corrupt."

**Watchlist Industries**
The 7 donor industry categories flagged for alignment scoring: defense, pharma, oil & gas, finance/banking, tech, foreign-interest PACs (e.g. AIPAC), real estate.

**Prominent Member**
One of the top 100 Members ranked by: (1) full committee chairs, (2) ranking minority members, (3) subcommittee chairs, (4) years of service descending — all derived from Congress.gov `/members` and `/committees` endpoints. This ranking determines which Members get LLM Summaries pre-generated at launch vs. on-demand. Previously called "Prominent Representative."

**LLM Summary**
A pre-generated, plain-English per-Representative summary following a strict 4-section template (bills sponsored, donor industries, stock trades, neutral pattern statement). Generated via the Vercel AI SDK `streamObject` call against `claude-sonnet-4-6`, returning a typed Zod-validated object with one field per section. Cached in Postgres. Staleness detected by comparing `generated_at` against `last_synced_at` per data type per Representative. For Prominent Representatives, pre-generated at launch. For remaining Representatives, generated on first Dashboard request — data layers render immediately while the summary streams in via Suspense.

**Bill Summary**
A one-sentence plain-English description of a bill, generated via `generateText` (Vercel AI SDK) at vote sync time and stored in the `bills` table. Not streamed — pre-generated and cached. Used in the Voting Record layer (Layer 2) to make each vote readable without legislative jargon.

**Data Sync Jobs**
Tiered background jobs that keep cached data fresh. Triggered on-demand inside server functions (staleness check on `last_synced_*_at`). Vote sync uses the House Clerk public XML feed (`clerk.house.gov/evs/{year}/roll{n}.xml`) — Congress.gov API v3 has no member votes endpoint. Funding sync uses OpenFEC `by_employer` aggregation (the `by_industry` endpoint is broken on FEC's side) with keyword-matching to watchlist industries. Bill enrichment (title, policy area) uses Congress.gov `/bill/{congress}/{type}/{number}`.

**Staleness Threshold**
Votes: re-sync if `lastSyncedVotesAt` is older than 24 hours. Funding: re-sync if `lastSyncedFinanceAt` is older than 7 days (FEC data changes slowly).

**Address Lookup**
The entry point flow. Accepts a full street address (preferred) or zip code. Resolves to a congressional district via the US Census Bureau geocoding API (Google Civic Information API was deprecated in 2024). The result is a **Member Selection** — a list of 3 Members: the 1 House Representative for the resolved district, plus the 2 US Senators for the resolved state. The Voter selects one Member to view their Dashboard. If a bare zip code spans multiple districts, the UI prompts for a full street address.
