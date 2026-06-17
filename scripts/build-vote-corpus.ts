/**
 * Builds the deep Vote Corpus (ADR 0005). Run once to backfill, then daily via
 * cron to pick up new rolls (the SyncState cursor makes it incremental).
 *
 *   npm run corpus:build               # seed members + House + Senate + scores
 *   npm run corpus:build -- --house    # House rolls only
 *   npm run corpus:build -- --senate   # Senate only
 *   npm run corpus:build -- --skip-seed --skip-scores
 */
import { prisma } from '#/db'
import { seedAllMembers } from '#/server/congress/member-lookup'
import { buildHouseCorpus, buildSenateCorpus } from '#/server/congress/corpus-sync'
import { computeScoresForRepresentative } from '#/server/scoring/follow-the-money'

const argv = process.argv.slice(2)
const args = new Set(argv)
const log = (msg: string) => console.log(`[corpus] ${msg}`)

// --senate-max=N throttles the per-senator GovTrack backfill depth.
const senateMaxArg = argv.find((a) => a.startsWith('--senate-max='))
const senateMax = senateMaxArg ? parseInt(senateMaxArg.split('=')[1], 10) : undefined

async function main() {
  const houseOnly = args.has('--house')
  const senateOnly = args.has('--senate')
  const doHouse = !senateOnly
  const doSenate = !houseOnly

  if (!args.has('--skip-seed')) {
    log('Seeding all members…')
    const { house, senate } = await seedAllMembers()
    log(`Seeded ${house} House + ${senate} Senate members`)
  }

  if (doHouse) {
    log('Building House corpus (roll-indexed)…')
    const r = await buildHouseCorpus({ log })
    log(`House done — bills touched: ${r.billsTouched}, votes inserted: ${r.votesInserted}`)
  }

  if (doSenate) {
    log(`Building Senate corpus (GovTrack per-member${senateMax ? `, max ${senateMax} bill votes` : ''})…`)
    const r = await buildSenateCorpus({ log, maxBillVotes: senateMax })
    log(`Senate done — senators synced: ${r.senatorsSynced}`)
  }

  if (!args.has('--skip-scores')) {
    log('Recomputing scores for reps with votes…')
    const reps = await prisma.representativeVote.findMany({
      distinct: ['representativeId'],
      select: { representativeId: true },
    })
    let n = 0
    for (const { representativeId } of reps) {
      try {
        await computeScoresForRepresentative(representativeId)
        n++
      } catch (e) {
        log(`  score recompute failed for rep ${representativeId}: ${e instanceof Error ? e.message : e}`)
      }
    }
    log(`Recomputed scores for ${n} reps`)
  }

  log('Corpus build complete.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
