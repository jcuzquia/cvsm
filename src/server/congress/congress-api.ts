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

// Maps raw API response (which uses directOrderName, partyHistory[], etc.)
// to the normalized CongressMember shape used throughout the app.
function normalizeMember(raw: any): CongressMember {
  const name =
    raw.directOrderName ??
    (raw.firstName && raw.lastName
      ? `${raw.firstName} ${raw.lastName}`
      : raw.invertedOrderName ?? raw.name ?? '')

  const partyName =
    raw.partyName ??
    raw.partyHistory?.[0]?.partyName ??
    'Unknown'

  const fecIds =
    raw.identifiers?.fecIds ??
    (raw.identifiers?.bioguideId ? undefined : undefined)

  return {
    bioguideId: raw.bioguideId,
    name,
    partyName,
    state: raw.state ?? '',
    district: raw.district ?? null,
    terms: raw.terms ?? [],
    depiction: raw.depiction,
    officialWebsiteUrl: raw.officialWebsiteUrl,
    identifiers: fecIds ? { fecIds } : raw.identifiers,
  }
}

export async function fetchHouseMemberByDistrict(
  stateCode: string,
  district: number,
): Promise<CongressMember | null> {
  const params = new URLSearchParams({
    api_key: apiKey(),
    chamber: 'House',
    currentMember: 'true',
    state: stateCode.toUpperCase(),
    district: String(district),
    format: 'json',
  })
  const res = await fetch(`${BASE}/member?${params}`)
  if (!res.ok) return null
  const data = await res.json()
  const members = (data.members ?? []).map(normalizeMember)
  return members[0] ?? null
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
  return {
    members: (data.members ?? []).map(normalizeMember),
    total: data.pagination?.count ?? 0,
  }
}

export async function fetchMemberById(
  bioguideId: string,
): Promise<CongressMember | null> {
  const params = new URLSearchParams({ api_key: apiKey(), format: 'json' })
  const res = await fetch(`${BASE}/member/${bioguideId}?${params}`)
  if (!res.ok) return null
  const data = await res.json()
  if (!data.member) return null
  return normalizeMember(data.member)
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

/**
 * The official CRS (Congressional Research Service) summary for a bill — a
 * neutral, factual description used as the input to industry classification
 * (ADR 0008). Returns the most recent summary version, HTML stripped. Null when
 * no summary has been published yet (common for very recent bills).
 */
export async function fetchBillSummaryCrs(
  congress: number,
  type: string,
  number: string,
): Promise<string | null> {
  const params = new URLSearchParams({ api_key: apiKey(), format: 'json' })
  const res = await fetch(
    `${BASE}/bill/${congress}/${type.toLowerCase()}/${number}/summaries?${params}`,
  )
  if (!res.ok) return null
  const data = await res.json()
  const summaries = data.summaries ?? []
  if (summaries.length === 0) return null
  // The API returns summaries oldest-first across bill versions; the last is the
  // most current. Strip HTML tags and collapse whitespace to plain text.
  const latest = summaries[summaries.length - 1]
  const text = (latest?.text ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text || null
}
