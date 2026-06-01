// Formerly Polygon.io — rebranded to Massive.com (October 2025)
// Docs: https://massive.com/docs/rest
const BASE = 'https://api.massive.com/v3'

export async function fetchTickerSector(
  ticker: string,
): Promise<{ gicsSector: string | null }> {
  const key = process.env.MASSIVE_API_KEY
  if (!key) throw new Error('MASSIVE_API_KEY is not set')

  const res = await fetch(
    `${BASE}/reference/tickers/${ticker.toUpperCase()}?apiKey=${key}`,
  )
  if (!res.ok) return { gicsSector: null }

  const data = await res.json()
  // API returns SIC description (not a GICS label) — used as the sector value
  return { gicsSector: data.results?.sic_description ?? null }
}
