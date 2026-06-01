const BASE = 'https://api.quiverquant.com/beta'

export interface QuiverTrade {
  Representative: string
  Ticker: string
  Transaction: string
  Range: string
  ReportDate: string
  TransactionDate: string
  Link?: string
}

export async function fetchHouseTrades(
  bioguideId?: string,
): Promise<QuiverTrade[]> {
  const key = process.env.QUIVER_API_KEY
  if (!key) throw new Error('QUIVER_API_KEY is not set')

  const endpoint = bioguideId
    ? `${BASE}/historical/congresstrading/${bioguideId}`
    : `${BASE}/live/congresstrading`

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${key}` },
  })
  if (!res.ok) return []
  return res.json()
}
