import { prisma } from '#/db'
import { fetchBillDetails } from './congress-api'
import { enrichBillIfNeeded } from '#/server/llm/bill-classify'
import { syncSenateVotesViaGovTrack } from './vote-sync'
import { NOOP_REPORTER  } from '#/server/sync/reporter'
import type {SyncReporter} from '#/server/sync/reporter';

// Builds the deep Vote Corpus (see ADR 0005). The House Clerk feed is
// roll-indexed — each roll XML lists every member's vote — so one pass over the
// rolls of a Congress builds the corpus for the whole chamber. Resumable via the
// SyncState cursor; safe to run repeatedly (idempotent upserts).

const CLERK_BASE = 'https://clerk.house.gov/evs'

type Log = (msg: string) => void

function congressForYear(year: number): number {
  return Math.floor((year - 1789) / 2) + 1
}

// Years of the Congress in session as of `now` (a 2-year span starting odd year).
export function currentCongressYears(now = new Date()): number[] {
  const y = now.getFullYear()
  const start = y % 2 === 1 ? y : y - 1
  return [start, start + 1].filter((yr) => yr <= y)
}

function parseLegisNum(legisNum: string): { billType: string; billNumber: string } | null {
  const clean = legisNum.trim().toUpperCase()
  const patterns: Array<[RegExp, string]> = [
    [/^H R (\d+)$/, 'hr'],
    [/^H J RES (\d+)$/, 'hjres'],
    [/^H CON RES (\d+)$/, 'hconres'],
    [/^H RES (\d+)$/, 'hres'],
    [/^S (\d+)$/, 's'],
    [/^S J RES (\d+)$/, 'sjres'],
    [/^S CON RES (\d+)$/, 'sconres'],
    [/^S RES (\d+)$/, 'sres'],
  ]
  for (const [re, type] of patterns) {
    const m = clean.match(re)
    if (m) return { billType: type, billNumber: m[1] }
  }
  return null
}

async function getLatestRollNumber(year: number): Promise<number> {
  let lo = 1
  let hi = 800
  let lastGood = 0
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const url = `${CLERK_BASE}/${year}/roll${String(mid).padStart(3, '0')}.xml`
    const res = await fetch(url, { method: 'HEAD' })
    if (res.ok) {
      lastGood = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return lastGood
}

interface RollData {
  legisNum: string
  date: string
  votes: Array<{ bioguideId: string; vote: string }>
}

// Returns null for quorum calls and non-bill votes (which carry no alignment signal).
async function fetchRoll(year: number, roll: number): Promise<RollData | null> {
  const url = `${CLERK_BASE}/${year}/roll${String(roll).padStart(3, '0')}.xml`
  const res = await fetch(url)
  if (!res.ok) return null
  const xml = await res.text()

  const voteType = xml.match(/<vote-type>([^<]+)<\/vote-type>/)?.[1] ?? ''
  if (voteType.toUpperCase().includes('QUORUM')) return null

  const get = (tag: string) =>
    xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1]?.trim() ?? ''

  const votes: RollData['votes'] = []
  const re =
    /<legislator[^>]*name-id="([^"]+)"[^>]*>[^<]*<\/legislator>\s*<vote>([^<]+)<\/vote>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null) {
    votes.push({ bioguideId: m[1], vote: m[2].trim() })
  }

  return { legisNum: get('legis-num'), date: get('action-date'), votes }
}

async function setCursor(key: string, cursor: number): Promise<void> {
  await prisma.syncState.upsert({
    where: { key },
    create: { key, cursor },
    update: { cursor },
  })
}

/**
 * Roll-indexed House backfill for the current Congress. Inserts one vote per
 * (rep, bill) — when a bill has multiple roll calls the latest (highest roll,
 * typically final passage) wins, which is the most substantive for alignment.
 */
export async function buildHouseCorpus(opts?: {
  years?: number[]
  log?: Log
  reporter?: SyncReporter
  /** Cap rolls processed this run (across all years). Throttles cron / bounds tests. */
  maxRollsPerRun?: number
}): Promise<{ billsTouched: number; votesInserted: number; rollsProcessed: number }> {
  const years = opts?.years ?? currentCongressYears()
  const log = opts?.log ?? (() => {})
  const reporter = opts?.reporter ?? NOOP_REPORTER
  const maxRollsPerRun = opts?.maxRollsPerRun ?? Infinity

  const reps = await prisma.representative.findMany({
    where: { chamber: 'house' },
    select: { id: true, bioguideId: true },
  })
  const repByBio = new Map(reps.map((r) => [r.bioguideId, r.id]))
  log(`House: ${repByBio.size} members tracked`)

  let billsTouched = 0
  let votesInserted = 0
  let rollsProcessed = 0
  let plannedRolls = 0 // grows as each year's maxRoll is learned; feeds the phase total

  await reporter.startPhase('house', 'House corpus (rolls)')

  for (const year of years) {
    if (rollsProcessed >= maxRollsPerRun) break
    const congress = congressForYear(year)
    const key = `house-rolls-${year}`
    const state = await prisma.syncState.findUnique({ where: { key } })
    const cursor = state?.cursor ?? 0
    const maxRoll = await getLatestRollNumber(year)
    if (maxRoll === 0) continue
    plannedRolls += Math.max(0, maxRoll - cursor)
    reporter.setTotal(plannedRolls)
    log(`House ${year}: rolls ${cursor + 1}..${maxRoll} (congress ${congress})`)

    for (let roll = cursor + 1; roll <= maxRoll; roll++) {
      if (rollsProcessed >= maxRollsPerRun) break
      rollsProcessed++
      reporter.tick()
      let rollData: RollData | null
      try {
        rollData = await fetchRoll(year, roll)
      } catch {
        log(`  roll ${roll}: fetch error — pausing, will resume next run`)
        break
      }

      const parsed = rollData ? parseLegisNum(rollData.legisNum) : null
      if (!rollData || !parsed) {
        await setCursor(key, roll) // procedural/quorum/non-bill — advance past it
        continue
      }

      const billId = `${parsed.billType.toUpperCase()}-${parsed.billNumber}-${congress}`
      const existing = await prisma.bill.findUnique({ where: { id: billId } })
      if (!existing) {
        const details = await fetchBillDetails(congress, parsed.billType, parsed.billNumber)
        await prisma.bill.upsert({
          where: { id: billId },
          create: {
            id: billId,
            title: details?.title ?? rollData.legisNum,
            policyArea: details?.policyArea ?? null,
            watchlistIndustry: null,
            introducedAt: details?.introducedDate ? new Date(details.introducedDate) : null,
          },
          update: {},
        })
      }
      if (!existing) reporter.note(`classifying ${billId}…`)
      await enrichBillIfNeeded(billId)
      billsTouched++

      const votedAt = new Date(rollData.date)
      const safeDate = isNaN(votedAt.getTime()) ? new Date() : votedAt

      for (const rv of rollData.votes) {
        const repId = repByBio.get(rv.bioguideId)
        if (!repId) continue
        await prisma.representativeVote.upsert({
          where: { representativeId_billId: { representativeId: repId, billId } },
          create: { representativeId: repId, billId, voteCast: rv.vote, partyVote: null, votedAt: safeDate },
          update: { voteCast: rv.vote, votedAt: safeDate },
        })
        votesInserted++
      }

      await setCursor(key, roll)
    }
  }

  await reporter.finishPhase()
  return { billsTouched, votesInserted, rollsProcessed }
}

/**
 * Deep per-member Senate backfill via GovTrack (the Senate feed is not
 * roll-indexed). ~100 senators only.
 */
export async function buildSenateCorpus(opts?: {
  maxBillVotes?: number
  log?: Log
  reporter?: SyncReporter
}): Promise<{ senatorsSynced: number }> {
  const maxBillVotes = opts?.maxBillVotes ?? 200
  const log = opts?.log ?? (() => {})
  const reporter = opts?.reporter ?? NOOP_REPORTER

  const senators = await prisma.representative.findMany({
    where: { chamber: 'senate' },
    select: { id: true, bioguideId: true, state: true, name: true },
  })
  log(`Senate: ${senators.length} members`)
  await reporter.startPhase('senate', 'Senate corpus (per senator)', senators.length)

  let senatorsSynced = 0
  for (const s of senators) {
    try {
      await syncSenateVotesViaGovTrack(s.id, s.bioguideId, s.state, maxBillVotes)
      senatorsSynced++
    } catch (e) {
      log(`  ${s.name} (${s.bioguideId}) failed: ${e instanceof Error ? e.message : e}`)
    }
    reporter.tick()
  }
  await reporter.finishPhase()
  return { senatorsSynced }
}
