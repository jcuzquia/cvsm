/**
 * Backfill STOCK Act trade disclosures for every member in the DB from Quiver's
 * bulk congressional-trading feed (both chambers, full history).
 *
 *   npm run trades:sync
 *
 * One pass fills the whole roster (the bulk feed is roster-wide, like the vote
 * corpus). For each member: wipe-and-reload their StockTrade rows from the feed
 * and stamp lastSyncedTradesAt — including members with zero trades, so
 * "checked, none" is distinct from "never synced".
 *
 * Raw ingest only: gicsSector / watchlistIndustry stay null and isFlagged stays
 * false. The curated ticker→industry mapping and the read-time conflict flag are
 * follow-ups (wayfinder tickets #4 / #2).
 */
import { prisma } from '#/db'
import { fetchBulkCongressTrades } from '#/server/quiver/quiver-api'
import { amountRangeFromSize, isEquity, normalizeDirection } from '#/server/quiver/normalize'
import { lookupWatchlistIndustry } from '#/server/quiver/ticker-industry-map'
import { createDbReporter } from '#/server/sync/reporter'

async function main() {
  const reporter = await createDbReporter('trades')
  try {
    await reporter.startPhase('fetch', 'Fetching Quiver bulk feed', null)
    const rows = await fetchBulkCongressTrades()
    reporter.note(`fetched ${rows.length} bulk rows`)
    await reporter.finishPhase()

    // Group normalized equity trades by BioGuideID.
    const byBioguide = new Map<
      string,
      Array<{
        ticker: string
        tradeDate: Date
        direction: string
        amountRange: string
        watchlistIndustry: string | null
      }>
    >()
    for (const r of rows) {
      if (!isEquity(r) || !r.Ticker || !r.BioGuideID || !r.Traded) continue
      const direction = normalizeDirection(r.Transaction)
      if (!direction) continue // skip Exchange etc.
      const tradeDate = new Date(r.Traded)
      if (Number.isNaN(tradeDate.getTime())) continue
      const ticker = r.Ticker.toUpperCase()
      ;(byBioguide.get(r.BioGuideID) ?? byBioguide.set(r.BioGuideID, []).get(r.BioGuideID)!).push({
        ticker,
        tradeDate,
        direction,
        amountRange: amountRangeFromSize(r.Trade_Size_USD),
        watchlistIndustry: lookupWatchlistIndustry(ticker),
      })
    }

    const reps = await prisma.representative.findMany({ select: { id: true, bioguideId: true } })
    await reporter.startPhase('write', 'Writing member trades', reps.length)

    let repsWithTrades = 0
    let totalTrades = 0
    for (const rep of reps) {
      const trades = byBioguide.get(rep.bioguideId) ?? []
      await prisma.$transaction([
        prisma.stockTrade.deleteMany({ where: { representativeId: rep.id } }),
        prisma.stockTrade.createMany({
          data: trades.map((t) => ({ ...t, representativeId: rep.id })),
        }),
        prisma.representative.update({
          where: { id: rep.id },
          data: { lastSyncedTradesAt: new Date() },
        }),
      ])
      if (trades.length > 0) repsWithTrades++
      totalTrades += trades.length
      reporter.tick()
    }
    await reporter.finishPhase()
    await reporter.finish()

    console.log(
      `\nDone: ${totalTrades} trades across ${repsWithTrades}/${reps.length} members.`,
    )
  } catch (e) {
    await reporter.fail(e)
    throw e
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
