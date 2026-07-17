/**
 * Backfill `StockTrade.watchlistIndustry` from the curated ticker→industry
 * table, in place and network-free (no Quiver re-fetch). Idempotent: running it
 * again reasserts the same mapping. Rows whose ticker isn't in the curated table
 * are left null (unflaggable/uncharted, by design — wayfinder #4).
 *
 *   npm run trades:map
 *
 * Fills the column both the conflict flag (#6) and the timeline chart (#7) read.
 * `gicsSector` is intentionally left null — its source (Polygon/GICS) is deferred
 * per the sync design (#5); nothing on the flag or chart path needs it.
 */
import { prisma } from '#/db'
import { TICKER_INDUSTRY } from '#/server/quiver/ticker-industry-map'

async function main() {
  // Invert the curated table: industry → [tickers].
  const byIndustry = new Map<string, string[]>()
  for (const [ticker, industry] of Object.entries(TICKER_INDUSTRY)) {
    ;(byIndustry.get(industry) ?? byIndustry.set(industry, []).get(industry)!).push(ticker)
  }

  // Clear any stale mapping first, so a removed/rebucketed ticker doesn't linger.
  const cleared = await prisma.stockTrade.updateMany({
    where: { watchlistIndustry: { not: null } },
    data: { watchlistIndustry: null },
  })
  console.log(`cleared ${cleared.count} previously-mapped rows`)

  let mappedRows = 0
  for (const [industry, tickers] of byIndustry) {
    const res = await prisma.stockTrade.updateMany({
      where: { ticker: { in: tickers } },
      data: { watchlistIndustry: industry },
    })
    mappedRows += res.count
    console.log(`  ${industry.padEnd(16)} ${tickers.length} tickers → ${res.count} rows`)
  }

  const total = await prisma.stockTrade.count()
  const pct = total ? ((mappedRows / total) * 100).toFixed(1) : '0.0'
  console.log(`\nDone: ${mappedRows}/${total} trades mapped (${pct}%).`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
