const BASE = 'https://api.open.fec.gov/v1'

export interface FecIndustryTotal {
  industry_name: string
  total: number
  cycle: number
}

export async function fetchTopDonorIndustries(
  fecCandidateId: string,
  cycle: number,
): Promise<FecIndustryTotal[]> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const params = new URLSearchParams({
    api_key: key,
    candidate_id: fecCandidateId,
    cycle: String(cycle),
    sort: '-total',
    per_page: '10',
  })

  const res = await fetch(
    `${BASE}/schedules/schedule_a/by_industry/?${params}`,
  )
  if (!res.ok) return []
  const data = await res.json()
  return (data.results ?? []).map((r: any) => ({
    industry_name: r.industry ?? r.industry_name ?? 'Unknown',
    total: r.total ?? 0,
    cycle,
  }))
}

export async function fetchTopPacContributors(
  fecCandidateId: string,
  cycle: number,
): Promise<Array<{ name: string; total: number; committeeId: string }>> {
  const key = process.env.OPENFEC_API_KEY
  if (!key) throw new Error('OPENFEC_API_KEY is not set')

  const params = new URLSearchParams({
    api_key: key,
    candidate_id: fecCandidateId,
    cycle: String(cycle),
    sort: '-total',
    per_page: '5',
    committee_type: 'N,Q,O,V,W', // PAC types
  })

  const res = await fetch(
    `${BASE}/schedules/schedule_a/by_contributor/?${params}`,
  )
  if (!res.ok) return []
  const data = await res.json()
  return (data.results ?? []).map((r: any) => ({
    name: r.contributor_name ?? 'Unknown',
    total: r.total ?? 0,
    committeeId: r.committee_id ?? '',
  }))
}
