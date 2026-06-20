import { prisma } from '#/db'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import { PRO_ISRAEL_PAC_COMMITTEE_IDS } from '#/lib/pro-israel-pacs'
import { COMMITTEE_ID_TO_INDUSTRY } from '#/lib/industry-pacs'

const BASE = 'https://api.open.fec.gov/v1'
const STALENESS_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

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
  const res = await fetch(`${BASE}/candidates/?${params}`)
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

  const res = await fetch(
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

async function fetchPacContributorTotals(
  committeeId: string,
  cycle: number,
): Promise<
  Array<{ name: string; total: number; contributorCommitteeId: string }>
> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const totals = new Map<string, { total: number; committeeId: string }>()
  let lastIndex: string | null = null
  let lastAmount: number | null = null
  const MAX_PAGES = 15

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      api_key: key,
      committee_id: committeeId,
      two_year_transaction_period: String(cycle),
      contributor_type: 'committee',
      per_page: '100',
      sort: '-contribution_receipt_amount',
    })
    if (lastIndex !== null) {
      params.set('last_index', lastIndex)
      params.set('last_contribution_receipt_amount', String(lastAmount))
    }

    const res = await fetch(`${BASE}/schedules/schedule_a/?${params}`)
    if (!res.ok) break

    const data = await res.json()
    const results: any[] = data.results ?? []
    if (results.length === 0) break

    for (const r of results) {
      // Skip memo entries — they restate money already counted on a parent row.
      if (r.memo_code === 'X') continue
      const name: string = r.contributor_name ?? 'Unknown'
      const amount: number = r.contribution_receipt_amount ?? 0
      // The donor committee's FEC ID is in `contributor_id` for committee
      // contributions; `contributor_committee_id` comes back null here.
      const cid: string = r.contributor_id ?? ''
      const existing = totals.get(name)
      totals.set(name, {
        total: (existing?.total ?? 0) + amount,
        committeeId: existing?.committeeId ?? cid,
      })
    }

    const lastIdxs = data.pagination?.last_indexes
    if (!lastIdxs || results.length < 100) break
    lastIndex = lastIdxs.last_index ?? null
    lastAmount = lastIdxs.last_contribution_receipt_amount ?? null
    if (lastIndex === null) break
  }

  return Array.from(totals.entries()).map(
    ([name, { total, committeeId: cid }]) => ({
      name,
      total,
      contributorCommitteeId: cid,
    }),
  )
}

// Fetch contributions from the pro-Israel PAC network to a candidate committee,
// split into two streams:
//   - direct:  hard money a pro-Israel PAC itself gave (committee entity)
//   - bundled: earmarked *individual* donations routed through a conduit PAC
//              (AIPAC's PAC is a conduit — these carry its committee_id and are
//              the bulk of the money)
//
// Money is identified by matching each receipt's `contributor_id` against the
// pro-Israel committee list. We must page through the candidate's receipts and
// match in code rather than use the `contributor_committee_id` FEC filter, which
// is silently IGNORED by the API (it returns the candidate's full receipt set
// regardless of the value). We do NOT restrict to contributor_type=committee,
// because earmarked donations through the AIPAC conduit are individual-entity.
// Memo entries (memo_code 'X') are excluded and rows are deduped by sub_id.
async function fetchProIsraelNetworkContributions(
  committeeId: string,
  cycle: number,
): Promise<{ direct: number; bundled: number }> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const idSet = new Set(PRO_ISRAEL_PAC_COMMITTEE_IDS)
  const seen = new Set<string>()
  let direct = 0
  let bundled = 0

  let lastIndex: string | null = null
  let lastAmount: number | null = null
  const MAX_PAGES = 30 // pro-Israel money is large-dollar; desc sort surfaces it early

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      api_key: key,
      committee_id: committeeId,
      two_year_transaction_period: String(cycle),
      per_page: '100',
      sort: '-contribution_receipt_amount',
    })
    if (lastIndex !== null) {
      params.set('last_index', lastIndex)
      params.set('last_contribution_receipt_amount', String(lastAmount))
    }

    const res = await fetch(`${BASE}/schedules/schedule_a/?${params}`)
    if (!res.ok) break
    const data = await res.json()
    const results: any[] = data.results ?? []
    if (results.length === 0) break

    for (const r of results) {
      if (r.memo_code === 'X') continue
      const cid: string = r.contributor_id ?? ''
      if (!idSet.has(cid)) continue
      const id = r.sub_id != null ? String(r.sub_id) : null
      if (id) {
        if (seen.has(id)) continue
        seen.add(id)
      }
      const amount = r.contribution_receipt_amount ?? 0
      const isIndividual = r.entity_type === 'IND' || r.is_individual === true
      if (isIndividual) bundled += amount
      else direct += amount
    }

    const lastIdxs = data.pagination?.last_indexes
    if (!lastIdxs || results.length < 100) break
    lastIndex = lastIdxs.last_index ?? null
    lastAmount = lastIdxs.last_contribution_receipt_amount ?? null
    if (lastIndex === null) break
  }

  return { direct, bundled }
}

// Fetch independent expenditures made on behalf of a candidate by pro-Israel
// outside groups (primarily AIPAC's United Democracy Project, Schedule E).
// Queries each pro-Israel committee individually to avoid scanning all IEs.
async function fetchProIsraelIETotal(
  fecCandidateId: string,
  cycle: number,
): Promise<number> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const fetches = PRO_ISRAEL_PAC_COMMITTEE_IDS.map(async (proIsraelId) => {
    const params = new URLSearchParams({
      api_key: key,
      candidate_id: fecCandidateId,
      committee_id: proIsraelId,
      cycle: String(cycle),
      support_oppose_indicator: 'S',
      per_page: '100',
    })
    const res = await fetch(`${BASE}/schedules/schedule_e/?${params}`)
    if (!res.ok) return 0
    const data = await res.json()
    return (data.results ?? []).reduce(
      (sum: number, r: any) => sum + (r.expenditure_amount ?? 0),
      0,
    )
  })

  const totals = await Promise.all(fetches)
  return totals.reduce((a, b) => a + b, 0)
}

async function fetchCommitteeTotals(
  committeeId: string,
  cycle: number,
): Promise<{ receipts: number; pacTotal: number; individualTotal: number }> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const res = await fetch(
    `${BASE}/committee/${committeeId}/totals/?api_key=${key}&cycle=${cycle}`,
  )
  if (!res.ok) return { receipts: 0, pacTotal: 0, individualTotal: 0 }
  const data = await res.json()
  const r = data.results?.[0] ?? {}
  return {
    receipts: r.receipts ?? 0,
    pacTotal: r.other_political_committee_contributions ?? 0,
    individualTotal: r.individual_contributions ?? 0,
  }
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

    const currentYear = new Date().getFullYear()
    const cycles = [
      currentYear % 2 === 0 ? currentYear : currentYear - 1,
      currentYear % 2 === 0 ? currentYear - 2 : currentYear - 3,
    ]

    for (const cycle of cycles) {
      const pacContributors = await fetchPacContributorTotals(
        committeeId,
        cycle,
      )

      // Aggregate by watchlist industry using exact PAC committee-ID matching
      // (curated allowlists). This replaces brittle employer-name keyword matching,
      // which mis-classified e.g. a campaign's own bank as finance-industry money.
      const industryTotals = new Map<WatchlistIndustry, number>()
      for (const { total, contributorCommitteeId } of pacContributors) {
        const industry = COMMITTEE_ID_TO_INDUSTRY[contributorCommitteeId]
        if (industry) {
          industryTotals.set(
            industry,
            (industryTotals.get(industry) ?? 0) + total,
          )
        }
      }

      // Upsert industry PAC funding sources
      for (const [industry, amount] of industryTotals) {
        await prisma.fundingSource.upsert({
          where: {
            representativeId_industryName_electionCycle_contributionType: {
              representativeId,
              industryName: WATCHLIST_INDUSTRY_LABELS[industry],
              electionCycle: cycle,
              contributionType: 'direct',
            },
          },
          create: {
            representativeId,
            industryName: WATCHLIST_INDUSTRY_LABELS[industry],
            openSecretsCode: null,
            amount: BigInt(Math.round(amount)),
            electionCycle: cycle,
            isWatchlist: true,
            contributionType: 'direct',
          },
          update: {
            amount: BigInt(Math.round(amount)),
          },
        })
      }

      // Pro-Israel PACs: direct hard money + bundled/conduit individual money
      // (Schedule A, identified by committee ID), deduped and split by entity type.
      const proIsrael = await fetchProIsraelNetworkContributions(
        committeeId,
        cycle,
      )
      for (const [stream, amount] of [
        ['direct', proIsrael.direct],
        ['bundled', proIsrael.bundled],
      ] as const) {
        if (amount <= 0) continue
        await prisma.fundingSource.upsert({
          where: {
            representativeId_industryName_electionCycle_contributionType: {
              representativeId,
              industryName: WATCHLIST_INDUSTRY_LABELS['pro-israel-pacs'],
              electionCycle: cycle,
              contributionType: stream,
            },
          },
          create: {
            representativeId,
            industryName: WATCHLIST_INDUSTRY_LABELS['pro-israel-pacs'],
            openSecretsCode: null,
            amount: BigInt(Math.round(amount)),
            electionCycle: cycle,
            isWatchlist: true,
            contributionType: stream,
          },
          update: {
            amount: BigInt(Math.round(amount)),
          },
        })
      }

      // Pro-Israel PACs: independent expenditures (Schedule E, outside spending)
      const proIsraelIE = await fetchProIsraelIETotal(resolvedFecId, cycle)
      if (proIsraelIE > 0) {
        await prisma.fundingSource.upsert({
          where: {
            representativeId_industryName_electionCycle_contributionType: {
              representativeId,
              industryName: WATCHLIST_INDUSTRY_LABELS['pro-israel-pacs'],
              electionCycle: cycle,
              contributionType: 'independent_expenditure',
            },
          },
          create: {
            representativeId,
            industryName: WATCHLIST_INDUSTRY_LABELS['pro-israel-pacs'],
            openSecretsCode: null,
            amount: BigInt(Math.round(proIsraelIE)),
            electionCycle: cycle,
            isWatchlist: true,
            contributionType: 'independent_expenditure',
          },
          update: {
            amount: BigInt(Math.round(proIsraelIE)),
          },
        })
      }

      // Overall PAC total
      const totals = await fetchCommitteeTotals(committeeId, cycle)
      if (totals.pacTotal > 0) {
        await prisma.fundingSource.upsert({
          where: {
            representativeId_industryName_electionCycle_contributionType: {
              representativeId,
              industryName: 'PAC Contributions (Total)',
              electionCycle: cycle,
              contributionType: 'direct',
            },
          },
          create: {
            representativeId,
            industryName: 'PAC Contributions (Total)',
            openSecretsCode: null,
            amount: BigInt(Math.round(totals.pacTotal)),
            electionCycle: cycle,
            isWatchlist: false,
            contributionType: 'direct',
          },
          update: {
            amount: BigInt(Math.round(totals.pacTotal)),
          },
        })
      }
    }
  } finally {
    syncInProgress.delete(representativeId)
  }
}
