/**
 * Builds the deep Vote Corpus (ADR 0005). Run once to backfill, then daily via
 * cron to pick up new rolls (the SyncState cursor makes it incremental).
 *
 *   npm run corpus:build                       # seed members + House + Senate + scores
 *   npm run corpus:build -- --house            # House rolls only
 *   npm run corpus:build -- --senate           # Senate only
 *   npm run corpus:build -- --skip-seed --skip-scores
 *   npm run corpus:build -- --member=G000359   # deep-sync ONE member (+score), by bioguide id
 *   npm run corpus:build -- --member=G000359,F000484 --member-max=300
 */
import { prisma } from '#/db'
import { seedAllMembers } from '#/server/congress/member-lookup'
import { buildHouseCorpus, buildSenateCorpus } from '#/server/congress/corpus-sync'
import {
  syncSenateVotesViaGovTrack,
  syncHouseVotesFromClerk,
} from '#/server/congress/vote-sync'
import { computeScoresForRepresentative } from '#/server/scoring/follow-the-money'
import { createDbReporter } from '#/server/sync/reporter'

const argv = process.argv.slice(2)
const args = new Set(argv)
const log = (msg: string) => console.log(`[corpus] ${msg}`)

// --senate-max=N throttles the per-senator GovTrack backfill depth.
const senateMaxArg = argv.find((a) => a.startsWith('--senate-max='))
const senateMax = senateMaxArg ? parseInt(senateMaxArg.split('=')[1], 10) : undefined

// --member=ID[,ID...] deep-syncs specific members only (by bioguide id), at
// --member-max=N depth (default 200 — the point of a single-member run is depth).
const memberArg = argv.find((a) => a.startsWith('--member='))
const memberIds = memberArg ? memberArg.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean) : []
const memberMaxArg = argv.find((a) => a.startsWith('--member-max='))
const memberMax = memberMaxArg ? parseInt(memberMaxArg.split('=')[1], 10) : 200

async function syncOneMember(bioguideId: string) {
  const rep = await prisma.representative.findUnique({
    where: { bioguideId },
    select: { id: true, name: true, chamber: true, state: true },
  })
  if (!rep) {
    log(`  ${bioguideId}: not found in DB (seed first)`)
    return
  }
  const before = await prisma.representativeVote.count({ where: { representativeId: rep.id } })
  if (rep.chamber === 'senate') {
    await syncSenateVotesViaGovTrack(rep.id, bioguideId, rep.state, memberMax)
  } else {
    await syncHouseVotesFromClerk(rep.id, bioguideId)
  }
  const after = await prisma.representativeVote.count({ where: { representativeId: rep.id } })
  await computeScoresForRepresentative(rep.id)
  log(`  ${rep.name} (${bioguideId}, ${rep.chamber}): ${before} → ${after} votes, score recomputed`)
}

async function main() {
  // Single-member mode: deep-sync just the named member(s) and exit.
  if (memberIds.length > 0) {
    log(`Deep-syncing ${memberIds.length} member(s) at max ${memberMax} bill votes…`)
    for (const id of memberIds) await syncOneMember(id)
    log('Member sync complete.')
    return
  }

  const houseOnly = args.has('--house')
  const senateOnly = args.has('--senate')
  const doHouse = !senateOnly
  const doSenate = !houseOnly

  const reporter = await createDbReporter('corpus')
  try {
    if (!args.has('--skip-seed')) {
      await reporter.startPhase('seed', 'Seeding members')
      const { house, senate } = await seedAllMembers()
      log(`Seeded ${house} House + ${senate} Senate members`)
      await reporter.finishPhase()
    }

    if (doHouse) {
      const r = await buildHouseCorpus({ log, reporter })
      log(`House done — bills touched: ${r.billsTouched}, votes inserted: ${r.votesInserted}`)
    }

    if (doSenate) {
      const r = await buildSenateCorpus({ log, reporter, maxBillVotes: senateMax })
      log(`Senate done — senators synced: ${r.senatorsSynced}`)
    }

    if (!args.has('--skip-scores')) {
      const reps = await prisma.representativeVote.findMany({
        distinct: ['representativeId'],
        select: { representativeId: true },
      })
      await reporter.startPhase('scores', 'Recomputing scores', reps.length)
      for (const { representativeId } of reps) {
        try {
          await computeScoresForRepresentative(representativeId)
        } catch (e) {
          log(`  score recompute failed for rep ${representativeId}: ${e instanceof Error ? e.message : e}`)
        }
        reporter.tick()
      }
      await reporter.finishPhase()
    }

    await reporter.finish()
    log('Corpus build complete.')
  } catch (e) {
    await reporter.fail(e)
    throw e
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
