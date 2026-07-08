/**
 * Re-sync FEC funding for already-populated members with the current
 * methodology (full-career, all committees per ADR 0006; pro-Israel conduit
 * Schedule B per ADR 0007). Members that have never been synced are skipped —
 * they pick up the current method automatically on first page view.
 *
 *   npm run resync-funding              # all members with funding rows or a stored FEC id
 *   npm run resync-funding -- --all     # every member in the DB (slow: resolves FEC ids from scratch)
 *
 * Resumable: each successful sync stamps lastSyncedFinanceAt, so re-running
 * continues where a crash left off (already-fresh members are skipped).
 */
import { prisma } from '#/db'
import { syncFundingForRepresentative } from '#/server/fec/funding-sync'
import { computeScoresForRepresentative } from '#/server/scoring/follow-the-money'
import { createDbReporter } from '#/server/sync/reporter'

const all = process.argv.includes('--all')

async function main() {
  const reporter = await createDbReporter('funding')
  const targets = all
    ? await prisma.representative.findMany({ select: { id: true, bioguideId: true, name: true, fecCandidateId: true } })
    : await prisma.representative.findMany({
        where: {
          OR: [
            { fecCandidateId: { not: null } },
            { fundingSources: { some: {} } },
          ],
        },
        select: { id: true, bioguideId: true, name: true, fecCandidateId: true },
      })

  console.log(`Re-syncing funding for ${targets.length} member(s)…`)

  // Clear the staleness gate so the current collector runs for each.
  await prisma.representative.updateMany({
    where: { id: { in: targets.map((t) => t.id) } },
    data: { lastSyncedFinanceAt: null },
  })

  await reporter.startPhase('members', 'Re-syncing member funding', targets.length)
  let done = 0
  try {
    for (const t of targets) {
      try {
        await syncFundingForRepresentative(t.id, t.fecCandidateId)
        await computeScoresForRepresentative(t.id)
        const proIsrael = await prisma.fundingSource.aggregate({
          where: { representativeId: t.id, industryName: 'Pro-Israel PACs' },
          _sum: { amount: true },
        })
        const pi = proIsrael._sum.amount ?? 0n
        done++
        console.log(`  [${done}/${targets.length}] ${t.name} (${t.bioguideId}) — pro-Israel $${pi.toLocaleString()}`)
      } catch (e) {
        console.error(`  FAILED ${t.name} (${t.bioguideId}):`, e instanceof Error ? e.message : e)
      }
      reporter.tick()
    }
    await reporter.finishPhase()
    await reporter.finish()
  } catch (e) {
    await reporter.fail(e)
    throw e
  }
  console.log(`Done. Re-synced ${done}/${targets.length}.`)
  await prisma.$disconnect()
}

main()
