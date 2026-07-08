/**
 * Rebuild bill classification under the two-stage pipeline (ADR 0009: an
 * industry-agnostic Bill Mechanism Profile → a combined stance-mapping call).
 * Two cache layers exist, so there are two invalidation levels — no version
 * stamp, a deliberate one-off wipe (consistent with ADR 0008):
 *
 *   npm run reclassify-stances              # re-map only (default, cheap)
 *   npm run reclassify-stances -- --profiles # full rebuild (re-reads bills)
 *
 * Default (re-map): wipe BillIndustryStance, KEEP cached profiles. Re-runs
 * stage 2 from the existing profiles. Use after a stage-2 (mapping) prompt
 * change or when a new Watchlist Industry is added — no bill is re-read.
 *
 * --profiles (full rebuild): also clear Bill.mechanismProfile, forcing stage 1
 * to re-extract every bill. Use after a stage-1 (extraction) prompt or model
 * change.
 *
 * Both then recompute Follow the Money Scores for every rep that has votes.
 * Resumable-ish: enrichBillIfNeeded skips a bill whose profile+stances already
 * exist, so a re-run after a crash continues where it stopped.
 */
import { prisma } from '#/db'
import { Prisma } from '#/generated/prisma/client'
import { enrichBillIfNeeded } from '#/server/llm/bill-classify'
import { computeScoresForRepresentative } from '#/server/scoring/follow-the-money'
import { createDbReporter } from '#/server/sync/reporter'

async function main() {
  const rebuildProfiles = process.argv.includes('--profiles')
  const reporter = await createDbReporter('reclassify')

  try {
    await reporter.startPhase('clear', 'Clearing stances/profiles')
    const deleted = await prisma.billIndustryStance.deleteMany({})
    console.log(`Cleared ${deleted.count} stance(s).`)

    if (rebuildProfiles) {
      const cleared = await prisma.bill.updateMany({
        where: { NOT: { mechanismProfile: { equals: Prisma.DbNull } } },
        data: { mechanismProfile: Prisma.DbNull },
      })
      console.log(`Cleared ${cleared.count} mechanism profile(s) — full rebuild.`)
    } else {
      console.log('Keeping cached mechanism profiles — re-mapping only.')
    }
    await reporter.finishPhase()

    const bills = await prisma.bill.findMany({ select: { id: true } })
    await reporter.startPhase('classify', 'Classifying bills', bills.length)
    for (const b of bills) {
      reporter.note(`classifying ${b.id}…`)
      try {
        await enrichBillIfNeeded(b.id)
      } catch (e) {
        console.error(`  FAILED bill ${b.id}:`, e instanceof Error ? e.message : e)
      }
      reporter.tick()
    }
    await reporter.finishPhase()

    const reps = await prisma.representative.findMany({
      where: { votes: { some: {} } },
      select: { id: true },
    })
    await reporter.startPhase('scores', 'Recomputing scores', reps.length)
    for (const r of reps) {
      try {
        await computeScoresForRepresentative(r.id)
      } catch (e) {
        console.error(`  FAILED rep ${r.id}:`, e instanceof Error ? e.message : e)
      }
      reporter.tick()
    }
    await reporter.finishPhase()

    await reporter.finish()
    console.log('Done.')
  } catch (e) {
    await reporter.fail(e)
    throw e
  }
  await prisma.$disconnect()
}

main()
