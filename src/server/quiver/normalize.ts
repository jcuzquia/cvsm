/**
 * Pure normalization helpers turning a raw Quiver bulk row into the fields
 * `StockTrade` stores. Kept side-effect-free for unit testing.
 */
import type { BulkCongressTrade } from './quiver-api'

/** Quiver `TickerType` values that are real tradeable equities. */
const EQUITY_TYPES = new Set(['ST', 'Stock'])

export function isEquity(t: BulkCongressTrade): boolean {
  return t.TickerType != null && EQUITY_TYPES.has(t.TickerType)
}

/**
 * Map a Quiver `Transaction` to BUY / SELL. Returns null for anything that
 * isn't a buy or sell (e.g. "Exchange") — those rows are skipped, since
 * `StockTrade.direction` can't be null and the UI only renders BUY/SELL.
 */
export function normalizeDirection(transaction: string | null): 'BUY' | 'SELL' | null {
  if (!transaction) return null
  const t = transaction.trim().toLowerCase()
  if (t.startsWith('purchase')) return 'BUY'
  if (t.startsWith('sale')) return 'SELL'
  return null
}

/**
 * The fixed STOCK Act disclosure bands, keyed by lower bound. Quiver's bulk
 * `Trade_Size_USD` is exactly a band's lower bound, so it identifies the band.
 */
const BANDS: Array<[number, string]> = [
  [1_001, '$1,001 - $15,000'],
  [15_001, '$15,001 - $50,000'],
  [50_001, '$50,001 - $100,000'],
  [100_001, '$100,001 - $250,000'],
  [250_001, '$250,001 - $500,000'],
  [500_001, '$500,001 - $1,000,000'],
  [1_000_001, '$1,000,001 - $5,000,000'],
  [5_000_001, '$5,000,001 - $25,000,000'],
  [25_000_001, '$25,000,001 - $50,000,000'],
  [50_000_001, 'over $50,000,000'],
]

/**
 * Reconstruct the readable amount range from `Trade_Size_USD` (a lower bound).
 * Falls back to `"$N+"` if the value doesn't match a known band.
 */
export function amountRangeFromSize(tradeSizeUsd: string | null): string {
  const n = tradeSizeUsd ? Math.round(parseFloat(tradeSizeUsd)) : NaN
  if (!Number.isFinite(n)) return 'Unknown'
  const band = BANDS.find(([lower]) => lower === n)
  return band ? band[1] : `$${n.toLocaleString('en-US')}+`
}

/**
 * Parse a stored `amountRange` string back into numeric dollar bounds, for the
 * timeline chart's cumulative net-flow line and its lower→upper envelope. Pulls
 * the `$#,###` figures straight out of the label so it round-trips every `BANDS`
 * entry and both fallbacks:
 *   - two figures ("$1,001 - $15,000")  → [lower, upper]
 *   - one figure  ("over $50,000,000", "$N+") → [n, n] (open-ended treated as its floor)
 *   - none        ("Unknown")           → [0, 0]
 * `mid` is the band midpoint — the honest point estimate we plot the line at,
 * since STOCK Act discloses a range, never an exact amount.
 */
export function amountBounds(amountRange: string): { lower: number; upper: number; mid: number } {
  const figures = (amountRange.match(/[\d,]+/g) ?? [])
    .map((s) => Number(s.replace(/,/g, '')))
    .filter((n) => Number.isFinite(n))
  if (figures.length === 0) return { lower: 0, upper: 0, mid: 0 }
  const lower = figures[0]
  const upper = figures.length > 1 ? figures[figures.length - 1] : figures[0]
  return { lower, upper, mid: (lower + upper) / 2 }
}
