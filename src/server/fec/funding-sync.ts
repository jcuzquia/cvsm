import { prisma } from '#/db'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'

const BASE = 'https://api.open.fec.gov/v1'
const STALENESS_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

// Keyword → watchlist industry mapping for employer name matching
// Keywords match against both PAC contributor names and individual donor employer names.
// PAC names follow patterns like "BOEING COMPANY PAC", "AMERICAN BANKERS ASSOCIATION PAC"
const EMPLOYER_KEYWORDS: Array<{
  keywords: string[]
  industry: WatchlistIndustry
}> = [
  {
    keywords: [
      'lockheed', 'raytheon', 'boeing', 'northrop', 'general dynamics',
      'l3 technologies', 'leidos', 'bae systems', 'huntington ingalls', 'textron',
      'defense', 'aerospace', 'military', 'army', 'navy', 'air force',
      'general atomics', 'harris corporation', 'saic', 'booz allen',
      'national defense', 'armed forces',
    ],
    industry: 'defense',
  },
  {
    keywords: [
      'pfizer', 'merck', 'abbvie', 'eli lilly', 'bristol-myers', 'amgen',
      'gilead', 'astrazeneca', 'novartis', 'genentech', 'biogen',
      'regeneron', 'moderna', 'pharmaceutical', 'biotech', 'pharma',
      'drug', 'humana', 'unitedhealth', 'united health', 'cigna', 'aetna',
      'anthem', 'cvs', 'walgreen', 'health care', 'healthcare', 'hospital',
      'medical', 'clinic', 'nurse', 'physician', 'american health',
      'health insurance', 'managed care',
    ],
    industry: 'pharma',
  },
  {
    keywords: [
      'exxon', 'chevron', 'conocophillips', 'shell', 'halliburton',
      'pioneer natural', 'devon energy', 'marathon oil', 'valero',
      'phillips 66', 'petroleum', 'oil', 'natural gas', 'lng',
      'energy transfer', 'kinder morgan', 'pipeline', 'refin',
      'koch', 'american petroleum', 'american gas', 'western energy',
      'electric cooperative', 'electric cooperat', 'coal', 'mining',
      'cms energy', 'dominion energy', 'duke energy', 'southern company',
    ],
    industry: 'oil-gas',
  },
  {
    keywords: [
      'goldman sachs', 'jp morgan', 'jpmorgan', 'morgan stanley',
      'bank of america', 'wells fargo', 'citigroup', 'citibank',
      'blackstone', 'blackrock', 'vanguard', 'fidelity', 'charles schwab',
      'american express', 'visa', 'mastercard', 'paypal', 'capital one',
      'bank', 'financial', 'investment company', 'securities',
      'insurance', 'insured retirement', 'mutual life', 'annuity',
      'asset management', 'credit union', 'american bankers',
      'national association of insurance', 'investment company institute',
    ],
    industry: 'finance-banking',
  },
  {
    keywords: [
      'google', 'alphabet', 'microsoft', 'apple', 'meta', 'amazon',
      'nvidia', 'intel', 'qualcomm', 'salesforce', 'oracle', 'ibm',
      'cisco', 'linkedin', 'uber', 'lyft', 'airbnb',
      'software', 'technology', 'tech', 'computer', 'semiconductor',
      'at&t', 'verizon', 'comcast', 'charter communications', 'tmobile',
      'telecom', 'telecommunications', 'nbcuniversal', 'broadcaster',
      'internet', 'wireless',
    ],
    industry: 'tech',
  },
  {
    keywords: [
      'real estate', 'realtors', 'realty', 'reit', 'property',
      'coldwell', 're/max', 'keller williams', 'cushman', 'cbre', 'jll',
      'homebuilder', 'lennar', 'pulte', 'dr horton', 'toll brothers',
      'national association of realtors', 'mortgage bankers',
      'apartment', 'housing', 'national realty',
    ],
    industry: 'real-estate',
  },
  {
    keywords: [
      'aipac', 'american israel', 'pro-israel', 'j street',
      'american jewish', 'israel public affairs',
    ],
    industry: 'foreign-interest-pacs',
  },
]

function classifyEmployer(employer: string): WatchlistIndustry | null {
  const lower = employer.toLowerCase()
  for (const { keywords, industry } of EMPLOYER_KEYWORDS) {
    if (keywords.some((kw) => lower.includes(kw))) return industry
  }
  return null
}

const STATE_ABBR: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA',
  Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA',
  Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD',
  Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS',
  Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH',
  'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC',
  'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA',
  'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN',
  Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA', Washington: 'WA',
  'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
}

async function getFecCandidateIdByName(
  name: string,
  state: string,
): Promise<string | null> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  // "Nancy Pelosi" → "Pelosi"; "Pelosi, Nancy" → "Pelosi"
  const lastName = name.includes(',')
    ? name.split(',')[0].trim()
    : name.split(' ').pop() ?? name

  // FEC requires 2-letter state code
  const stateCode = state.length === 2 ? state : (STATE_ABBR[state] ?? state)

  const params = new URLSearchParams({
    api_key: key,
    name: lastName,
    state: stateCode,
    office: 'H',
    per_page: '10',
  })
  const res = await fetch(`${BASE}/candidates/?${params}`)
  if (!res.ok) return null
  const data = await res.json()

  const candidates: any[] = data.results ?? []
  // Prefer most recently active candidate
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

  // Pick the H-type (House) committee with the most recent cycle
  const houseCmtes = committees
    .filter((c) => c.committee_type === 'H')
    .sort((a, b) => Math.max(...(b.cycles ?? [0])) - Math.max(...(a.cycles ?? [0])))

  return houseCmtes[0]?.committee_id ?? committees[0]?.committee_id ?? null
}

async function fetchPacContributorTotals(
  committeeId: string,
  cycle: number,
): Promise<Array<{ name: string; total: number }>> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  // contributor_type=committee returns PAC-to-candidate transfers
  // Paginate through all records (typically 200-1000 per cycle)
  const totals = new Map<string, number>()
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
      const name: string = r.contributor_name ?? 'Unknown'
      const amount: number = r.contribution_receipt_amount ?? 0
      totals.set(name, (totals.get(name) ?? 0) + amount)
    }

    const lastIdxs = data.pagination?.last_indexes
    if (!lastIdxs || results.length < 100) break
    lastIndex = lastIdxs.last_index ?? null
    lastAmount = lastIdxs.last_contribution_receipt_amount ?? null
    if (lastIndex === null) break
  }

  return Array.from(totals.entries()).map(([name, total]) => ({ name, total }))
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

export async function syncFundingForRepresentative(
  representativeId: number,
  fecCandidateId: string | null,
): Promise<void> {
  const rep = await prisma.representative.findUnique({
    where: { id: representativeId },
    select: { name: true, state: true, lastSyncedFinanceAt: true },
  })
  if (!rep) return

  const isStale =
    !rep?.lastSyncedFinanceAt ||
    Date.now() - rep.lastSyncedFinanceAt.getTime() > STALENESS_MS

  if (!isStale) return

  // Resolve FEC candidate ID if Congress.gov didn't provide one
  let resolvedFecId = fecCandidateId
  if (!resolvedFecId) {
    resolvedFecId = await getFecCandidateIdByName(rep.name, rep.state)
    if (resolvedFecId) {
      await prisma.representative.update({
        where: { id: representativeId },
        data: { fecCandidateId: resolvedFecId },
      })
    }
  }
  if (!resolvedFecId) return

  const committeeId = await getFecCommitteeId(resolvedFecId)
  if (!committeeId) return

  const currentYear = new Date().getFullYear()
  const cycles = [
    currentYear % 2 === 0 ? currentYear : currentYear - 1,
    currentYear % 2 === 0 ? currentYear - 2 : currentYear - 3,
  ]

  for (const cycle of cycles) {
    const pacContributors = await fetchPacContributorTotals(committeeId, cycle)

    // Aggregate by watchlist industry using PAC contributor names
    const industryTotals = new Map<WatchlistIndustry, number>()
    for (const { name, total } of pacContributors) {
      const industry = classifyEmployer(name) // same keyword matching on PAC names
      if (industry) {
        industryTotals.set(industry, (industryTotals.get(industry) ?? 0) + total)
      }
    }

    // Also add PAC total as a combined entry for non-classified PAC money
    const totals = await fetchCommitteeTotals(committeeId, cycle)

    // Upsert industry funding sources
    for (const [industry, amount] of industryTotals) {
      await prisma.fundingSource.upsert({
        where: {
          representativeId_industryName_electionCycle: {
            representativeId,
            industryName: WATCHLIST_INDUSTRY_LABELS[industry],
            electionCycle: cycle,
          },
        },
        create: {
          representativeId,
          industryName: WATCHLIST_INDUSTRY_LABELS[industry],
          openSecretsCode: null,
          amount: BigInt(Math.round(amount)),
          electionCycle: cycle,
          isWatchlist: true,
        },
        update: {
          amount: BigInt(Math.round(amount)),
        },
      })
    }

    // Store overall PAC total as a funding source if significant
    if (totals.pacTotal > 0) {
      await prisma.fundingSource.upsert({
        where: {
          representativeId_industryName_electionCycle: {
            representativeId,
            industryName: 'PAC Contributions (Total)',
            electionCycle: cycle,
          },
        },
        create: {
          representativeId,
          industryName: 'PAC Contributions (Total)',
          openSecretsCode: null,
          amount: BigInt(Math.round(totals.pacTotal)),
          electionCycle: cycle,
          isWatchlist: false,
        },
        update: {
          amount: BigInt(Math.round(totals.pacTotal)),
        },
      })
    }
  }

  await prisma.representative.update({
    where: { id: representativeId },
    data: { lastSyncedFinanceAt: new Date() },
  })
}
