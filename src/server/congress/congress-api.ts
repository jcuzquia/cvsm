const BASE = 'https://api.congress.gov/v3'

function apiKey() {
  const key = process.env.CONGRESS_API_KEY
  if (!key) throw new Error('CONGRESS_API_KEY is not set')
  return key
}

export interface CongressMember {
  bioguideId: string
  name: string
  partyName: string
  state: string
  district: number | null
  terms: Array<{ startYear: number; chamber: string }>
  depiction?: { imageUrl?: string }
  officialWebsiteUrl?: string
  identifiers?: { fecIds?: string[] }
}

export interface CongressVote {
  congress: number
  session: number
  rollNumber: string
  date: string
  question: string
  result: string
  bill?: { number: string; type: string; congress: number }
}

export async function fetchHouseMembers(
  offset = 0,
  limit = 250,
): Promise<{ members: CongressMember[]; total: number }> {
  const params = new URLSearchParams({
    api_key: apiKey(),
    chamber: 'House',
    currentMember: 'true',
    offset: String(offset),
    limit: String(limit),
    format: 'json',
  })
  const res = await fetch(`${BASE}/member?${params}`)
  if (!res.ok) throw new Error(`Congress API error: ${res.status}`)
  const data = await res.json()
  return { members: data.members ?? [], total: data.pagination?.count ?? 0 }
}

export async function fetchMemberById(
  bioguideId: string,
): Promise<CongressMember | null> {
  const params = new URLSearchParams({ api_key: apiKey(), format: 'json' })
  const res = await fetch(`${BASE}/member/${bioguideId}?${params}`)
  if (!res.ok) return null
  const data = await res.json()
  return data.member ?? null
}

export async function fetchMemberVotes(
  bioguideId: string,
  offset = 0,
  limit = 20,
): Promise<CongressVote[]> {
  const params = new URLSearchParams({
    api_key: apiKey(),
    offset: String(offset),
    limit: String(limit),
    format: 'json',
  })
  const res = await fetch(
    `${BASE}/member/${bioguideId}/votes?${params}`,
  )
  if (!res.ok) return []
  const data = await res.json()
  return data.votes ?? []
}

export async function fetchBillDetails(
  congress: number,
  type: string,
  number: string,
): Promise<{ title: string; policyArea?: string; introducedDate?: string } | null> {
  const params = new URLSearchParams({ api_key: apiKey(), format: 'json' })
  const res = await fetch(
    `${BASE}/bill/${congress}/${type.toLowerCase()}/${number}?${params}`,
  )
  if (!res.ok) return null
  const data = await res.json()
  const bill = data.bill
  return {
    title: bill?.title ?? '',
    policyArea: bill?.policyArea?.name,
    introducedDate: bill?.introducedDate,
  }
}
