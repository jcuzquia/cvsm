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

// Normalized (last|first) key for matching FEC candidate records to the same
// person. FEC has no cross-office person id, so name+state is the linkage.
function fecNameKey(raw: string): string {
  const up = raw.toUpperCase().replace(/[.’']/g, '').trim()
  const hasComma = up.includes(',')
  const last = (hasComma ? up.split(',')[0] : (up.split(/\s+/).pop() ?? '')).trim()
  const rest = hasComma ? up.split(',').slice(1).join(' ') : up
  const first = rest.trim().split(/\s+/)[0] ?? ''
  return `${last}|${first}`
}

// A Member who switches chambers gets a NEW FEC candidate id — and a new
// principal committee — per office (e.g. a Representative elected to the
// Senate). ADR 0006 collects the ENTIRE FEC career, so we must union every
// committee across all of the person's candidate ids, not just the
// current-office one. Sibling candidacies are found by exact normalized name
// within the member's state (FEC has no person id), which avoids pulling in
// unrelated same-surname candidates. Returns both the candidate ids (for the
// Schedule E / IE pass, which filters by candidate_id) and the committee ids
// (for the Schedule A receipts pass, which filters by committee_id).
async function getMemberFecIdentity(
  resolvedFecId: string,
  name: string,
  state: string,
): Promise<{ candidateIds: string[]; committeeIds: string[] }> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const stateCode = state.length === 2 ? state : (STATE_ABBR[state] ?? state)
  const lastName = name.includes(',')
    ? name.split(',')[0].trim()
    : (name.split(' ').pop() ?? name)

  const candidateIds = new Set<string>([resolvedFecId])

  // Find sibling candidacies in the same state (both offices — no office filter).
  const params = new URLSearchParams({
    api_key: key,
    name: lastName,
    state: stateCode,
    per_page: '50',
  })
  const res = await fecFetch(`${BASE}/candidates/?${params}`)
  if (res.ok) {
    const data = await res.json()
    const results: any[] = data.results ?? []
    // Prefer the resolved candidate's own FEC name as the match key; fall back
    // to the Congress.gov name if it isn't in the result set.
    const self = results.find((c) => c.candidate_id === resolvedFecId)
    const wantKey = fecNameKey(self?.name ?? name)
    for (const c of results) {
      if (!c.candidate_id) continue
      if (c.candidate_id === resolvedFecId || fecNameKey(c.name ?? '') === wantKey) {
        candidateIds.add(c.candidate_id)
      }
    }
  }

  // Union the principal committee(s) across every candidate id.
  const committeeIds = new Set<string>()
  for (const candId of candidateIds) {
    const cres = await fecFetch(
      `${BASE}/candidate/${candId}/committees/?api_key=${key}&per_page=20`,
    )
    if (!cres.ok) continue
    const cdata = await cres.json()
    const committees: any[] = cdata.results ?? []
    const principal = committees.filter(
      (c) => c.committee_type === 'H' || c.committee_type === 'S',
    )
    const chosen = principal.length > 0 ? principal : committees
    for (const c of chosen) if (c.committee_id) committeeIds.add(c.committee_id)
  }

  return { candidateIds: [...candidateIds], committeeIds: [...committeeIds] }
}

// --- Corporate watchlist money: one efficient full-career query -------------
// Corporate-industry PAC committee IDs, OR'd into a single Schedule A query as
// repeated `contributor_id` filters. The API DOES honor `contributor_id`
// server-side (unlike `contributor_committee_id`, which it silently ignores),
// so this returns ONLY the money we care about — a few hundred rows even for a
// decades-long incumbent — instead of paging the candidate's entire receipt
// stream.
//
// Pro-Israel money is NOT collected here. Those PACs are conduits that bundle
// individual donations earmarked to a candidate; the earmarks land on the
// candidate's Schedule A under the *individual donor's* contributor_id (not the
// PAC's), so a contributor_id query structurally misses them (it caught AIPAC
// but $0 of J Street). They are collected instead from each PAC's own
// Schedule B disbursements — see fetchProIsraelConduitContributions and
// ADR 0007.
const CORPORATE_CONTRIBUTOR_IDS = [
  ...new Set(Object.values(INDUSTRY_PAC_COMMITTEE_IDS).flat()),
]

function industryForContributor(cid: string): WatchlistIndustry | undefined {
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

// Fetch ALL corporate-industry watchlist money a member's committees received
// across their ENTIRE career, in one pass. Accepts every committee the member
// ever controlled (a chamber switch produces a new committee per office — see
// getMemberFecIdentity), OR'd via repeated committee_id. No cycle filter → all
// history. Each receipt is classified by contributor_id → industry. Corporate
// PACs give from their treasury, so this is direct money. Deduped by sub_id;
// memo 'X' entries excluded. Result is pre-aggregated per (industry, cycle,
// committee, stream). Pro-Israel money is handled separately — see
// fetchProIsraelConduitContributions.
async function fetchWatchlistCareerContributions(
  committeeIds: string[],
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
      per_page: '100',
      sort: '-contribution_receipt_date',
    })
    for (const cid of committeeIds) params.append('committee_id', cid)
    for (const id of CORPORATE_CONTRIBUTOR_IDS) params.append('contributor_id', id)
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

// Pro-Israel conduit + direct money, sourced from each pro-Israel PAC's own
// Schedule B disbursements TO the member's committees. This is the authoritative
// FEC record of bundled (earmarked individual) money: conduits like AIPAC,
// JStreetPAC and JACPAC collect individual donations earmarked for a candidate
// and forward them, each filed as a Schedule B "EARMARKED CONDUIT…" line. That
// money lands on the candidate's Schedule A under the *individual donor's* id,
// so the contributor_id query in fetchWatchlistCareerContributions cannot see it
// (it caught AIPAC but $0 of J Street). Reading the PAC's Schedule B instead
// captures the full stream — fully paginated, this reproduces TrackAIPAC's
// per-PAC totals (J Street → Slotkin = $280,120) — and avoids the double-count
// that summing both schedules would cause (the same dollars appear on each
// side). Deduped by sub_id; memo lines are KEPT (they are part of the conduit
// total). Each disbursement is classified by description: an EARMARK/CONDUIT
// line is `bundled`, anything else is the PAC's own `direct` contribution.
// See ADR 0007.
async function fetchProIsraelConduitContributions(
  memberCommitteeIds: string[],
): Promise<CareerContribution[]> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const agg = new Map<string, CareerContribution>() // cycle|pac|stream
  const seen = new Set<string>()
  const MAX_PAGES = 60

  for (const pac of PRO_ISRAEL_PAC_COMMITTEE_IDS) {
    let lastIndex: string | null = null
    let lastDate: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({
        api_key: key,
        committee_id: pac,
        per_page: '100',
        sort: '-disbursement_date',
      })
      for (const cid of memberCommitteeIds) params.append('recipient_committee_id', cid)
      if (lastIndex !== null) {
        params.set('last_index', lastIndex)
        params.set('last_disbursement_date', String(lastDate))
      }

      const res = await fecFetch(`${BASE}/schedules/schedule_b/?${params}`)
      if (!res.ok) break
      const data = await res.json()
      const results: any[] = data.results ?? []
      if (results.length === 0) break

      for (const r of results) {
        const sub = r.sub_id != null ? String(r.sub_id) : null
        if (sub) {
          if (seen.has(sub)) continue
          seen.add(sub)
        }
        const cycle: number = r.two_year_transaction_period
        if (!cycle) continue
        const amount: number = r.disbursement_amount ?? 0
        if (amount <= 0) continue
        const desc: string = (r.disbursement_description ?? '').toUpperCase()
        const stream: 'direct' | 'bundled' =
          desc.includes('EARMARK') || desc.includes('CONDUIT') ? 'bundled' : 'direct'
        const k = `${cycle}|${pac}|${stream}`
        const e = agg.get(k)
        if (e) e.amount += amount
        else
          agg.set(k, {
            industry: 'pro-israel-pacs',
            cycle,
            committeeId: pac,
            committeeName: PRO_ISRAEL_PAC_NAMES[pac] ?? pac,
            stream,
            amount,
          })
      }

      const lastIdxs = data.pagination?.last_indexes
      if (!lastIdxs || results.length < 100) break
      lastIndex = lastIdxs.last_index ?? null
      lastDate = lastIdxs.last_disbursement_date ?? null
      if (lastIndex === null) break
    }
  }

  return [...agg.values()]
}

// Career-wide pro-Israel independent expenditures (Schedule E, outside spending
// on the member's behalf), bucketed by cycle → committee → summed amount.
// Queries each pro-Israel committee with no cycle filter, across every candidate
// id the person held (chamber switches produce multiple), OR'd via repeated
// candidate_id.
async function fetchProIsraelIECareer(
  fecCandidateIds: string[],
): Promise<Map<number, Map<string, number>>> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const byCycle = new Map<number, Map<string, number>>()
  for (const proIsraelId of PRO_ISRAEL_PAC_COMMITTEE_IDS) {
    const params = new URLSearchParams({
      api_key: key,
      committee_id: proIsraelId,
      support_oppose_indicator: 'S',
      per_page: '100',
    })
    for (const cid of fecCandidateIds) params.append('candidate_id', cid)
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

    // Every committee the person ever controlled, across all their candidate
    // ids (chamber switches produce more than one) — see getMemberFecIdentity.
    const { candidateIds, committeeIds } = await getMemberFecIdentity(
      resolvedFecId,
      rep.name,
      rep.state,
    )
    if (committeeIds.length === 0) return

    // Both lookups succeeded — stamp now to prevent re-triggering this sync.
    await prisma.representative.update({
      where: { id: representativeId },
      data: { lastSyncedFinanceAt: new Date() },
    })

    // Full-career organized watchlist money. We collect the entire career (not a
    // fixed window) because donor influence persists and durable multi-cycle
    // relationships are the core signal — see CONTEXT.md "Funding Lookback
    // Window" / "Donor Relationship Durability". Corporate-industry PAC money
    // comes from the candidate's Schedule A (contributor_id); pro-Israel money
    // comes from each conduit PAC's Schedule B (so bundled earmarks the Schedule
    // A query can't see are captured) — see ADR 0007.
    const corporate = await fetchWatchlistCareerContributions(committeeIds)
    const proIsrael = await fetchProIsraelConduitContributions(committeeIds)
    const career = [...corporate, ...proIsrael]
    const ieByCycle = await fetchProIsraelIECareer(candidateIds)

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
