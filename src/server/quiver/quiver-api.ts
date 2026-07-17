const BASE = 'https://api.quiverquant.com/beta'

/**
 * One row of Quiver's bulk congressional-trading feed
 * (`GET /beta/bulk/congresstrading`). Covers both chambers, full history,
 * keyed by `BioGuideID`. Only a subset of fields is used here.
 *
 * Note: `Trade_Size_USD` is the *lower bound* of the disclosed STOCK Act range
 * (e.g. "15001.0"), not an exact figure — see `normalize.ts`.
 */
export interface BulkCongressTrade {
  Ticker: string | null
  TickerType: string | null
  Transaction: string | null
  Trade_Size_USD: string | null
  Traded: string | null
  BioGuideID: string | null
  Chamber: string | null
}

/**
 * Fetch the entire bulk congressional-trading feed (all members, full history).
 * This is the authoritative backfill source; the historical-by-bioguide path is
 * a *ticker* slot and returns empty for a member id (see the wayfinder research).
 */
export async function fetchBulkCongressTrades(): Promise<BulkCongressTrade[]> {
  const key = process.env.QUIVER_API_KEY
  if (!key) throw new Error('QUIVER_API_KEY is not set')

  const res = await fetch(`${BASE}/bulk/congresstrading`, {
    headers: { Authorization: `Bearer ${key}` },
  })
  if (!res.ok) {
    throw new Error(`Quiver bulk feed failed: ${res.status} ${res.statusText}`)
  }
  return res.json()
}
