# ADR 0010 — Sync Run progress is a phased, persisted record read via an injected reporter

**Status**: Accepted

## Context
Batch backfills (`corpus:build`, `resync-funding`, `reclassify-stances`) — **Sync Runs** — are long, often backgrounded jobs. Visibility today is ad-hoc `console.log` (House every 25 rolls, Senate every 10) plus the `SyncState` roll cursor. Two gaps: bill classification runs silently at ~23s/bill, so the console shows minutes of dead air; and once a run is backgrounded (output redirected to a file), "how far along is it?" can't be answered without having captured that stdout. We want operator visibility that survives backgrounding.

Scope note: this targets **operator** visibility for Sync Runs, not the end-user on-demand **Data Sync Job** path (funding already polls an in-memory `isSyncInProgress` flag; votes block). That path is deliberately out of scope.

## Decision
Persist per-run progress and read it back out of band.

- **A `SyncRun` record is the source of truth; logs mirror it.** Long runs are backgrounded, so ephemeral stdout can't answer "how far along?". A queryable record can.
- **Progress is phased, not a flat counter.** A run is an ordered list of named phases (`seed`, `house`, `senate`, `classify`, `scores`, …), each `{ key, label, done, total?, status }`. The time is dominated by one phase (classification); a flat counter hides exactly that, and the phases carry different units (rolls vs. senators vs. bills vs. reps) that don't share a denominator. `total` is nullable — a phase whose size isn't known up front (bills discovered mid-House-pass) shows a bare count.
- **One `SyncRun` table with a JSON `phases` column** — not a normalized `SyncRun`/`SyncPhase` split. The phases list is small, bounded, and always read as a unit with its run; the join buys nothing. Consistent with `Bill.mechanismProfile` (ADR 0009).
- **Row per invocation, with a stalled heuristic.** Each run inserts a fresh row, keeping duration/outcome history ("did last night's build finish, how long did classification take?"). A run whose `updatedAt` is older than ~5 minutes reads as `stalled`, not `running`, so a crashed run isn't shown as live forever.
- **Progress is emitted via an injected `reporter`, mirroring the existing `log` seam.** The sync core (`buildHouseCorpus`, `buildSenateCorpus`, `syncFundingForRepresentative`, the classify loop) takes a `reporter` with `startPhase / tick / setTotal / finishPhase / fail`. The *script* wires a DB-backed reporter that writes `SyncRun` and throttles writes (flush on phase change + at most ~once/second); tests and the on-demand path pass a no-op. The core never references the `SyncRun` table.
- **Read via `sync:status` CLI + a self-narrating console.** `npm run sync:status` prints the latest run per kind (phases, `done/total`, elapsed, stalled flag). The DB-backed reporter also prints counters as it advances, giving the classification phase a per-bill heartbeat. No live TUI — it doesn't survive backgrounding, which is the actual usage pattern.

## Considered alternatives
- **Logs only (no persistence).** Cheapest, but useless for a backgrounded run — the exact case that motivated this. Rejected.
- **Flat run-level counter.** Simple, but can't express "phase 4/5," forces a fake shared denominator, and buries the classification stall. Rejected.
- **Normalized `SyncRun` + `SyncPhase` tables.** Correct-looking, but phases are never queried independently; adds a join for no access-pattern benefit. Rejected.
- **Row-per-kind (latest-only).** No growth, but discards the duration/outcome history that makes persisted progress worth having. Rejected.
- **Sync functions write the `SyncRun` table directly.** Fewest parts, but welds the batch core to a persistence table (untestable without the DB, unusable from the on-demand path). Rejected for the injected reporter.
- **Live TUI.** Slick, but heavy for a solo-operator tool and incompatible with backgrounded runs. Rejected.

## Consequences
- A new `SyncRun` table and a `reporter` parameter threaded through the batch sync functions and their scripts.
- The stalled heuristic is time-based, so a genuinely slow phase that exceeds the threshold between heartbeats could momentarily read as `stalled`; the throttled per-phase writes (≤1s) keep the heartbeat fresh enough to avoid this in practice.
- `SyncRun` rows accumulate (one per run); trivial in volume, prune later if ever needed.
