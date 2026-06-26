/**
 * Wipe and rebuild every BillIndustryStance under the current classifier (ADR
 * 0008: the Central Mechanism Test + CRS-summary input). Cached stances are
 * skipped once written and stable by design, so a prompt/input change is inert
 * until the old rows are cleared — that's what this script does.
 *
 *   npm run reclassify-stances
 *
 * Steps:
 *   1. delete all BillIndustryStance rows
 *   2. re-run enrichBillIfNeeded for every bill (re-fetches the CRS summary if
 *      missing, then re-classifies each candidate industry)
 *   3. recompute Follow the Money Scores for every representative that has any
 *
 * Resumable-ish: enrichBillIfNeeded re-classifies only industries without a
 * stance, so a re-run after a crash continues from where it stopped.
 */
import { prisma } from '#/db'
import { enrichBillIfNeeded } from '#/server/llm/bill-classify'
import { computeScoresForRepresentative } from '#/server/scoring/follow-the-money'

async function main() {
  const deleted = await prisma.billIndustryStance.deleteMany({})
  console.log(`Cleared ${deleted.count} stance(s).`)

  const bills = await prisma.bill.findMany({ select: { id: true } })
  console.log(`Re-classifying ${bills.length} bill(s)…`)
  let done = 0
  for (const b of bills) {
    try {
      await enrichBillIfNeeded(b.id)
    } catch (e) {
      console.error(`  FAILED bill ${b.id}:`, e instanceof Error ? e.message : e)
    }
    done++
    if (done % 25 === 0) console.log(`  ${done}/${bills.length} bills`)
  }

  const reps = await prisma.representative.findMany({
    where: { votes: { some: {} } },
    select: { id: true },
  })
  console.log(`Recomputing scores for ${reps.length} representative(s)…`)
  for (const r of reps) {
    try {
      await computeScoresForRepresentative(r.id)
    } catch (e) {
      console.error(`  FAILED rep ${r.id}:`, e instanceof Error ? e.message : e)
    }
  }

  console.log('Done.')
  await prisma.$disconnect()
}

main()
