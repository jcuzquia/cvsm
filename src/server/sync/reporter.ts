/**
 * Sync Run progress reporting (ADR 0010).
 *
 * The batch backfill core (corpus/senate builds, and the script-owned member /
 * bill loops) emits progress through an injected `SyncReporter`, the same way
 * those functions already take an injected `log`. The core never touches the
 * `SyncRun` table:
 *   - scripts wire a DbSyncReporter (persists + narrates the console), and
 *   - tests / the on-demand path pass NOOP_REPORTER (does nothing).
 *
 * A run is an ordered list of Phases; each phase carries its own counter with a
 * nullable total (some phases don't know their size up front — e.g. bills
 * discovered mid-House-pass). Only one phase is `running` at a time; starting a
 * phase closes the previous.
 */
import { prisma } from '#/db'
import type { Prisma } from '#/generated/prisma/client'

export type PhaseStatus = 'running' | 'done' | 'failed'

export interface Phase {
  key: string
  label: string
  done: number
  total: number | null
  status: PhaseStatus
}

export interface SyncReporter {
  /** Begin a phase; closes the previous one as done. */
  startPhase: (key: string, label: string, total?: number | null) => Promise<void>
  /** Set/refine the current phase's total once it becomes known. */
  setTotal: (total: number | null) => void
  /** Advance the current phase's counter. */
  tick: (n?: number) => void
  /** One-off heartbeat line (e.g. "classifying HR-1-119…"); not counted. */
  note: (message: string) => void
  /** Mark the current phase done and flush. */
  finishPhase: () => Promise<void>
  /** Mark the run (and current phase) failed and flush. */
  fail: (error: unknown) => Promise<void>
  /** Mark the run done and flush. */
  finish: () => Promise<void>
}

/** Does nothing — for tests and the on-demand path. */
export const NOOP_REPORTER: SyncReporter = {
  async startPhase() {},
  setTotal() {},
  tick() {},
  note() {},
  async finishPhase() {},
  async fail() {},
  async finish() {},
}

const DB_FLUSH_MS = 1000 // throttle SyncRun writes within a phase
const CONSOLE_MS = 2000 // throttle the progress console line within a phase

function fmt(p: Phase): string {
  const pct = p.total ? ` (${p.done}/${p.total}, ${Math.floor((p.done / p.total) * 100)}%)` : ` (${p.done})`
  return `${p.label}${pct}`
}

class DbSyncReporter implements SyncReporter {
  private phases: Phase[] = []
  private current: Phase | null = null
  private status: 'running' | 'done' | 'failed' = 'running'
  private lastDbWrite = 0
  private lastConsole = 0
  private phaseStartedAt = 0

  private constructor(private readonly runId: number) {}

  static async create(kind: string): Promise<DbSyncReporter> {
    const run = await prisma.syncRun.create({ data: { kind, status: 'running', phases: [] } })
    console.log(`[sync] run #${run.id} (${kind}) started`)
    return new DbSyncReporter(run.id)
  }

  async startPhase(key: string, label: string, total: number | null = null): Promise<void> {
    if (this.current && this.current.status === 'running') this.current.status = 'done'
    this.current = { key, label, done: 0, total, status: 'running' }
    this.phases.push(this.current)
    this.phaseStartedAt = Date.now()
    console.log(`[sync] ▶ ${fmt(this.current)}`)
    await this.flush(true)
  }

  setTotal(total: number | null): void {
    if (this.current) this.current.total = total
    void this.flush()
  }

  tick(n = 1): void {
    if (!this.current) return
    this.current.done += n
    const now = Date.now()
    if (now - this.lastConsole >= CONSOLE_MS) {
      this.lastConsole = now
      console.log(`[sync]   ${fmt(this.current)}`)
    }
    void this.flush()
  }

  note(message: string): void {
    console.log(`[sync]   ${message}`)
  }

  async finishPhase(): Promise<void> {
    if (this.current) {
      this.current.status = 'done'
      const secs = ((Date.now() - this.phaseStartedAt) / 1000).toFixed(1)
      console.log(`[sync] ✔ ${fmt(this.current)} in ${secs}s`)
    }
    await this.flush(true)
  }

  async fail(error: unknown): Promise<void> {
    this.status = 'failed'
    if (this.current && this.current.status === 'running') this.current.status = 'failed'
    console.error(`[sync] ✖ run #${this.runId} failed:`, error instanceof Error ? error.message : error)
    await this.flush(true)
  }

  async finish(): Promise<void> {
    this.status = 'done'
    if (this.current && this.current.status === 'running') this.current.status = 'done'
    console.log(`[sync] run #${this.runId} done`)
    await this.flush(true)
  }

  private async flush(force = false): Promise<void> {
    const now = Date.now()
    if (!force && now - this.lastDbWrite < DB_FLUSH_MS) return
    this.lastDbWrite = now
    try {
      await prisma.syncRun.update({
        where: { id: this.runId },
        data: {
          status: this.status,
          phases: this.phases as unknown as Prisma.InputJsonValue,
        },
      })
    } catch {
      // progress persistence is best-effort; never let it break a sync
    }
  }
}

/** Create a DB-backed, console-narrating reporter for a Sync Run of `kind`. */
export function createDbReporter(kind: string): Promise<SyncReporter> {
  return DbSyncReporter.create(kind)
}
