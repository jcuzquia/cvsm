const BASE = 'https://www.googleapis.com/civicinfo/v2'

export interface CivicRepresentative {
  name: string
  party: string
  urls?: string[]
  channels?: Array<{ type: string; id: string }>
}

export interface CivicOffice {
  name: string
  divisionId: string
  levels?: string[]
  roles?: string[]
  officialIndices: number[]
}

export interface CivicResponse {
  offices: CivicOffice[]
  officials: CivicRepresentative[]
}

export async function lookupRepresentativeByAddress(
  address: string,
): Promise<{ bioguideId: null; name: string; party: string; district: string } | null> {
  const key = process.env.GOOGLE_CIVIC_API_KEY
  if (!key) throw new Error('GOOGLE_CIVIC_API_KEY is not set')

  const params = new URLSearchParams({
    key,
    address,
    levels: 'country',
    roles: 'legislatorLowerBody',
    includeOffices: 'true',
  })

  const res = await fetch(`${BASE}/representatives?${params}`)
  if (!res.ok) {
    if (res.status === 404) return null
    throw new Error(`Civic API error: ${res.status}`)
  }

  const data: CivicResponse = await res.json()

  const houseOffice = data.offices?.find(
    (o) =>
      o.levels?.includes('country') &&
      o.roles?.includes('legislatorLowerBody'),
  )
  if (!houseOffice || houseOffice.officialIndices.length === 0) return null

  const official = data.officials[houseOffice.officialIndices[0]]
  if (!official) return null

  // Extract district from divisionId e.g. "ocd-division/country:us/state:ca/cd:12"
  const districtMatch = houseOffice.divisionId.match(/cd:(\d+)/)
  const district = districtMatch ? districtMatch[1] : '0'

  return {
    bioguideId: null, // resolved via Congress.gov in next step
    name: official.name,
    party: official.party ?? 'Unknown',
    district: `${houseOffice.divisionId.match(/state:([a-z]+)/)?.[1]?.toUpperCase() ?? ''}-${district}`,
  }
}
