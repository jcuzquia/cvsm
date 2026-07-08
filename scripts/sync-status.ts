/**
 * Print the progress of Sync Runs (ADR 0010).
 *
 *   npm run sync:status            # latest run per kind
 *   npm run sync:status -- --all   # last 20 runs, newest first
 *
 * A run marked `running` whose heartbeat (updatedAt) is older than STALLED_MS is
 * shown as `stalled` — it almost certainly died without marking itself failed.
 */
import { prisma } from '#/db'
import type { Phase } from '#/server/sync/reporter'

const STALLED_MS = 5 * 60 * 1000

function ago(d: Date): string {
  const s = Math.floor((Date.now() - d.getTime()) / 1000)
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function effectiveStatus(status: string, updatedAt: Date): string {
  if (status === 'running' && Date.now() - updatedAt.getTime() > STALLED_MS) return 'stalled'
  return status
}

function phaseLine(p: Phase): string {
  const mark = p.status === 'done' ? '✔' : p.status === 'failed' ? '✖' : '▶'
  const count = p.total ? `${p.done}/${p.total} (${Math.floor((p.done / p.total) * 100)}%)` : `${p.done}`
  return `    ${mark} ${p.label} — ${count}`
}

async function main() {
  const all = process.argv.includes('--all')

  const runs = all
    ? await prisma.syncRun.findMany({ orderBy: { startedAt: 'desc' }, take: 20 })
    : await prisma.syncRun.findMany({ orderBy: { startedAt: 'desc' }, distinct: ['kind'] })

  if (runs.length === 0) {
    console.log('No sync runs recorded yet.')
    await prisma.$disconnect()
    return
  }

  for (const run of runs) {
    const status = effectiveStatus(run.status, run.updatedAt)
    const elapsed = Math.floor((run.updatedAt.getTime() - run.startedAt.getTime()) / 1000)
    console.log(
      `#${run.id} ${run.kind} — ${status.toUpperCase()} · started ${ago(run.startedAt)} · ${elapsed}s · updated ${ago(run.updatedAt)}`,
    )
    const phases = run.phases as unknown as Phase[]
    for (const p of phases) console.log(phaseLine(p))
    console.log('')
  }

  await prisma.$disconnect()
}

main()
