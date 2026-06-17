import { prisma } from '#/db'
import { seedAllMembers } from '#/server/congress/member-lookup'
import { buildHouseCorpus } from '#/server/congress/corpus-sync'

async function main() {
  const before = await prisma.representative.count()
  const { house, senate } = await seedAllMembers()
  const after = await prisma.representative.count()
  console.log(`Seeded: ${house} House + ${senate} Senate (reps ${before} → ${after})`)

  const r = await buildHouseCorpus({ maxRollsPerRun: 20, log: (m) => console.log('  ' + m) })
  console.log('Bounded run:', r)

  const votes = await prisma.representativeVote.count()
  const bills = await prisma.bill.count()
  const stances = await prisma.billIndustryStance.count()
  console.log(`Totals now — votes:${votes} bills:${bills} stances:${stances}`)
}
main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
