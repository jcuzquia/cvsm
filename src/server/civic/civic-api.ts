// Google Civic Information API deprecated its representatives endpoint in 2024.
// We use the US Census Bureau geocoding API instead — free, no key required.
const CENSUS_BASE = 'https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress'

const FIPS_TO_STATE: Record<string, string> = {
  '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA',
  '08': 'CO', '09': 'CT', '10': 'DE', '12': 'FL', '13': 'GA',
  '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA',
  '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD',
  '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO',
  '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ',
  '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH',
  '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC',
  '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT',
  '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY',
  '11': 'DC', '72': 'PR',
}

export interface DistrictResult {
  stateCode: string
  district: number
}

export async function lookupDistrictByAddress(
  address: string,
): Promise<DistrictResult | null> {
  const params = new URLSearchParams({
    address,
    benchmark: 'Public_AR_Current',
    vintage: 'Current_Current',
    layers: '54', // 119th Congressional Districts
    format: 'json',
  })

  const res = await fetch(`${CENSUS_BASE}?${params}`)
  if (!res.ok) return null

  const data = await res.json()
  const matches = data?.result?.addressMatches ?? []
  if (matches.length === 0) return null

  const geo = matches[0]?.geographies ?? {}
  const districts: any[] = geo['119th Congressional Districts'] ?? []
  if (districts.length === 0) return null

  const d = districts[0]
  const fips = d.STATE
  const stateCode = FIPS_TO_STATE[fips]
  if (!stateCode) return null

  // CD119 = "98" means delegate district (DC, territories) — no voting House member
  const districtNum = parseInt(d.CD119, 10)
  if (districtNum >= 98) return null

  return { stateCode, district: districtNum }
}
