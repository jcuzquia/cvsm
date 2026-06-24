import { prisma } from '#/db'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import { PRO_ISRAEL_PAC_COMMITTEE_IDS, PRO_ISRAEL_PAC_NAMES } from '#/lib/pro-israel-pacs'
import { COMMITTEE_ID_TO_INDUSTRY, INDUSTRY_PAC_COMMITTEE_IDS } from '#/lib/industry-pacs'

const BASE = 'https://api.open.fec.gov/v1'
const STALENESS_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

// --- FEC rate-limit-safe fetch ----------------------------------------------
// OpenFEC throttles to ~60 requests/minute (x-ratelimit-limit: 60). A naive
// `fetch` that bursts past the limit gets 429s — which callers used to swallow
// as `if (!res.ok) break`, silently dropping data. We serialize all FEC calls
// through a single spacing gate (~1.1s apart ≈ 54/min, safely under the cap) and
// retry on 429/5xx with backoff, honoring Retry-After.
const FEC_MIN_INTERVAL_MS = 1100
let fecNextSlot = 0

async function fecFetch(url: string, retries = 5): Promise<Response> {
  // Reserve the next spacing slot (serializes even concurrent callers).
  const now = Date.now()
  const slot = Math.max(now, fecNextSlot)
  fecNextSlot = slot + FEC_MIN_INTERVAL_MS
  const wait = slot - now
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))

  const res = await fetch(url)
  if ((res.status === 429 || res.status >= 500) && retries > 0) {
    const retryAfter = Number(res.headers.get('retry-after'))
    const backoff = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : (6 - retries) * 1500 + 1000 // 1s, 2.5s, 4s, 5.5s, 7s
    await new Promise((r) => setTimeout(r, backoff))
    return fecFetch(url, retries - 1)
  }
  return res
}

// Industry classification of PAC contributions is done by exact committee-ID
// matching against the curated allowlists in `#/lib/industry-pacs` (and
// `#/lib/pro-israel-pacs`), not by employer-name keywords. See ADR 0005 — the
// keyword matcher was retired because it produced false positives (e.g. a
// campaign's own bank counted as finance-industry money).

const STATE_ABBR: Record<string, string> = {
  Alabama: 'AL',
  Alaska: 'AK',
  Arizona: 'AZ',
  Arkansas: 'AR',
  California: 'CA',
  Colorado: 'CO',
  Connecticut: 'CT',
  Delaware: 'DE',
  Florida: 'FL',
  Georgia: 'GA',
  Hawaii: 'HI',
  Idaho: 'ID',
  Illinois: 'IL',
  Indiana: 'IN',
  Iowa: 'IA',
  Kansas: 'KS',
  Kentucky: 'KY',
  Louisiana: 'LA',
  Maine: 'ME',
  Maryland: 'MD',
  Massachusetts: 'MA',
  Michigan: 'MI',
  Minnesota: 'MN',
  Mississippi: 'MS',
  Missouri: 'MO',
  Montana: 'MT',
  Nebraska: 'NE',
  Nevada: 'NV',
  'New Hampshire': 'NH',
  'New Jersey': 'NJ',
  'New Mexico': 'NM',
  'New York': 'NY',
  'North Carolina': 'NC',
  'North Dakota': 'ND',
  Ohio: 'OH',
  Oklahoma: 'OK',
  Oregon: 'OR',
  Pennsylvania: 'PA',
  'Rhode Island': 'RI',
  'South Carolina': 'SC',
  'South Dakota': 'SD',
  Tennessee: 'TN',
  Texas: 'TX',
  Utah: 'UT',
  Vermont: 'VT',
  Virginia: 'VA',
  Washington: 'WA',
  'West Virginia': 'WV',
  Wisconsin: 'WI',
  Wyoming: 'WY',
}

async function getFecCandidateIdByName(
  name: string,
  state: string,
  chamber: string,
): Promise<string | null> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const lastName = name.includes(',')
    ? name.split(',')[0].trim()
    : (name.split(' ').pop() ?? name)

  const stateCode = state.length === 2 ? state : (STATE_ABBR[state] ?? state)
  const office = chamber === 'senate' ? 'S' : 'H'

  const params = new URLSearchParams({
    api_key: key,
    name: lastName,
    state: stateCode,
    office,
    per_page: '10',
  })
  const res = await fecFetch(`${BASE}/candidates/?${params}`)
  if (!res.ok) return null
  const data = await res.json()

  const candidates: any[] = data.results ?? []
  const sorted = candidates.sort(
    (a, b) =>
      Math.max(...(b.election_years ?? [0])) -
      Math.max(...(a.election_years ?? [0])),
  )
  return sorted[0]?.candidate_id ?? null
}

async function getFecCommitteeId(
  fecCandidateId: string,
): Promise<string | null> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const res = await fecFetch(
    `${BASE}/candidate/${fecCandidateId}/committees/?api_key=${key}&per_page=20`,
  )
  if (!res.ok) return null
  const data = await res.json()
  const committees: any[] = data.results ?? []

  // Prefer the committee type matching the candidate's office (H or S),
  // falling back to the first result.
  const principal = committees
    .filter((c) => c.committee_type === 'H' || c.committee_type === 'S')
    .sort(
      (a, b) => Math.max(...(b.cycles ?? [0])) - Math.max(...(a.cycles ?? [0])),
    )

  return principal[0]?.committee_id ?? committees[0]?.committee_id ?? null
}

// --- Watchlist money: one efficient full-career query -----------------------
// Every watchlist PAC committee ID (corporate industries + the pro-Israel
// network), OR'd into a single Schedule A query as repeated `contributor_id`
// filters. The API DOES honor `contributor_id` server-side (unlike
// `contributor_committee_id`, which it silently ignores), so this returns ONLY
// the money we care about — a few hundred rows even for a decades-long
// incumbent — instead of paging the candidate's entire receipt stream.
const PRO_ISRAEL_ID_SET = new Set(PRO_ISRAEL_PAC_COMMITTEE_IDS)
const ALL_WATCHLIST_CONTRIBUTOR_IDS = [
  ...new Set([
    ...Object.values(INDUSTRY_PAC_COMMITTEE_IDS).flat(),
    ...PRO_ISRAEL_PAC_COMMITTEE_IDS,
  ]),
]

function industryForContributor(cid: string): WatchlistIndustry | undefined {
  if (PRO_ISRAEL_ID_SET.has(cid)) return 'pro-israel-pacs'
  return COMMITTEE_ID_TO_INDUSTRY[cid]
}

type CareerContribution = {
  industry: WatchlistIndustry
  cycle: number
  committeeId: string
  committeeName: string
  stream: 'direct' | 'bundled'
  amount: number
}

// Fetch ALL organized watchlist money a candidate's committee received across
// their ENTIRE career, in one pass. No cycle filter → all history. Each receipt
// is classified by contributor_id → industry and split into direct (committee
// entity) vs bundled (individual entity, e.g. AIPAC conduit earmarks). Deduped
// by sub_id; memo 'X' entries excluded. Result is pre-aggregated per
// (industry, cycle, committee, stream).
async function fetchWatchlistCareerContributions(
  committeeId: string,
): Promise<CareerContribution[]> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const agg = new Map<string, CareerContribution>() // industry|cycle|cid|stream
  const seen = new Set<string>()
  let lastIndex: string | null = null
  let lastDate: string | null = null
  const MAX_PAGES = 60

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      api_key: key,
      committee_id: committeeId,
      per_page: '100',
      sort: '-contribution_receipt_date',
    })
    for (const id of ALL_WATCHLIST_CONTRIBUTOR_IDS) params.append('contributor_id', id)
    if (lastIndex !== null) {
      params.set('last_index', lastIndex)
      params.set('last_contribution_receipt_date', String(lastDate))
    }

    const res = await fecFetch(`${BASE}/schedules/schedule_a/?${params}`)
    if (!res.ok) break
    const data = await res.json()
    const results: any[] = data.results ?? []
    if (results.length === 0) break

    for (const r of results) {
      if (r.memo_code === 'X') continue
      const cid: string = r.contributor_id ?? ''
      const industry = industryForContributor(cid)
      if (!industry) continue
      const sub = r.sub_id != null ? String(r.sub_id) : null
      if (sub) {
        if (seen.has(sub)) continue
        seen.add(sub)
      }
      const cycle: number = r.two_year_transaction_period
      if (!cycle) continue
      const amount: number = r.contribution_receipt_amount ?? 0
      const isIndividual = r.entity_type === 'IND' || r.is_individual === true
      const stream: 'direct' | 'bundled' = isIndividual ? 'bundled' : 'direct'
      // For the bundled (conduit) stream the receipt's name is the *individual*
      // donor — label it with the conduit PAC's canonical name instead.
      const name = PRO_ISRAEL_PAC_NAMES[cid] ?? r.contributor_name ?? cid
      const k = `${industry}|${cycle}|${cid}|${stream}`
      const e = agg.get(k)
      if (e) e.amount += amount
      else agg.set(k, { industry, cycle, committeeId: cid, committeeName: name, stream, amount })
    }

    const lastIdxs = data.pagination?.last_indexes
    if (!lastIdxs || results.length < 100) break
    lastIndex = lastIdxs.last_index ?? null
    lastDate = lastIdxs.last_contribution_receipt_date ?? null
    if (lastIndex === null) break
  }

  return [...agg.values()]
}

// Career-wide pro-Israel independent expenditures (Schedule E, outside spending
// on the candidate's behalf), bucketed by cycle → committee → summed amount.
// Queries each pro-Israel committee with no cycle filter.
async function fetchProIsraelIECareer(
  fecCandidateId: string,
): Promise<Map<number, Map<string, number>>> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const byCycle = new Map<number, Map<string, number>>()
  for (const proIsraelId of PRO_ISRAEL_PAC_COMMITTEE_IDS) {
    const params = new URLSearchParams({
      api_key: key,
      candidate_id: fecCandidateId,
      committee_id: proIsraelId,
      support_oppose_indicator: 'S',
      per_page: '100',
    })
    const res = await fecFetch(`${BASE}/schedules/schedule_e/?${params}`)
    if (!res.ok) continue
    const data = await res.json()
    for (const r of data.results ?? []) {
      const cycle: number = r.cycle ?? r.two_year_transaction_period
      const amt: number = r.expenditure_amount ?? 0
      if (!cycle || amt <= 0) continue
      const m = byCycle.get(cycle) ?? new Map<string, number>()
      m.set(proIsraelId, (m.get(proIsraelId) ?? 0) + amt)
      byCycle.set(cycle, m)
    }
  }
  return byCycle
}

const syncInProgress = new Set<number>()

export function isSyncInProgress(representativeId: number): boolean {
  return syncInProgress.has(representativeId)
}

export async function syncFundingForRepresentative(
  representativeId: number,
  fecCandidateId: string | null,
): Promise<void> {
  if (syncInProgress.has(representativeId)) return

  const rep = await prisma.representative.findUnique({
    where: { id: representativeId },
    select: {
      name: true,
      state: true,
      chamber: true,
      lastSyncedFinanceAt: true,
    },
  })
  if (!rep) return

  const isStale =
    !rep.lastSyncedFinanceAt ||
    Date.now() - rep.lastSyncedFinanceAt.getTime() > STALENESS_MS

  if (!isStale) return

  syncInProgress.add(representativeId)
  try {
    let resolvedFecId = fecCandidateId
    if (!resolvedFecId) {
      resolvedFecId = await getFecCandidateIdByName(
        rep.name,
        rep.state,
        rep.chamber,
      )
      if (resolvedFecId) {
        await prisma.representative.update({
          where: { id: representativeId },
          data: { fecCandidateId: resolvedFecId },
        })
      }
    }
    // Don't stamp lastSyncedFinanceAt until we've confirmed candidate + committee
    // exist — so transient API failures don't block retries for 7 days.
    if (!resolvedFecId) return

    const committeeId = await getFecCommitteeId(resolvedFecId)
    if (!committeeId) return

    // Both lookups succeeded — stamp now to prevent re-triggering this sync.
    await prisma.representative.update({
      where: { id: representativeId },
      data: { lastSyncedFinanceAt: new Date() },
    })

    // Full-career organized watchlist money in one efficient OR'd query. We
    // collect the entire career (not a fixed window) because donor influence
    // persists and durable multi-cycle relationships are the core signal — see
    // CONTEXT.md "Funding Lookback Window" / "Donor Relationship Durability".
    const career = await fetchWatchlistCareerContributions(committeeId)
    const ieByCycle = await fetchProIsraelIECareer(resolvedFecId)

    // FundingSource rows: (industry, cycle, stream) → summed amount.
    const sourceTotals = new Map<
      string,
      { industry: WatchlistIndustry; cycle: number; stream: string; amount: number }
    >()
    // FundingContributor rows: per-PAC detail (already deduped per industry,
    // cycle, committee, stream by the fetch).
    const contributorRows: Array<{
      industry: WatchlistIndustry
      cycle: number
      committeeId: string
      committeeName: string
      contributionType: string
      amount: number
    }> = []

    for (const c of career) {
      const k = `${c.industry}|${c.cycle}|${c.stream}`
      const e = sourceTotals.get(k)
      if (e) e.amount += c.amount
      else sourceTotals.set(k, { industry: c.industry, cycle: c.cycle, stream: c.stream, amount: c.amount })
      contributorRows.push({
        industry: c.industry,
        cycle: c.cycle,
        committeeId: c.committeeId,
        committeeName: c.committeeName,
        contributionType: c.stream,
        amount: c.amount,
      })
    }

    // Fold in pro-Israel independent expenditures (own stream).
    for (const [cycle, byCommittee] of ieByCycle) {
      let cycleTotal = 0
      for (const [cid, sum] of byCommittee) {
        cycleTotal += sum
        contributorRows.push({
          industry: 'pro-israel-pacs',
          cycle,
          committeeId: cid,
          committeeName: PRO_ISRAEL_PAC_NAMES[cid] ?? cid,
          contributionType: 'independent_expenditure',
          amount: sum,
        })
      }
      if (cycleTotal > 0) {
        sourceTotals.set(`pro-israel-pacs|${cycle}|independent_expenditure`, {
          industry: 'pro-israel-pacs',
          cycle,
          stream: 'independent_expenditure',
          amount: cycleTotal,
        })
      }
    }

    // Full-career replace: wipe this rep's funding rows and rewrite. Simpler and
    // safer than per-cycle upserts now that the cycle set is open-ended.
    await prisma.fundingSource.deleteMany({ where: { representativeId } })
    await prisma.fundingContributor.deleteMany({ where: { representativeId } })

    if (sourceTotals.size > 0) {
      await prisma.fundingSource.createMany({
        data: [...sourceTotals.values()].map((s) => ({
          representativeId,
          industryName: WATCHLIST_INDUSTRY_LABELS[s.industry],
          openSecretsCode: null,
          amount: BigInt(Math.round(s.amount)),
          electionCycle: s.cycle,
          isWatchlist: true,
          contributionType: s.stream,
        })),
        skipDuplicates: true,
      })
    }
    if (contributorRows.length > 0) {
      await prisma.fundingContributor.createMany({
        data: contributorRows.map((r) => ({
          representativeId,
          industry: r.industry,
          committeeId: r.committeeId,
          committeeName: r.committeeName,
          electionCycle: r.cycle,
          contributionType: r.contributionType,
          amount: BigInt(Math.round(r.amount)),
        })),
        skipDuplicates: true,
      })
    }
  } finally {
    syncInProgress.delete(representativeId)
  }
}
