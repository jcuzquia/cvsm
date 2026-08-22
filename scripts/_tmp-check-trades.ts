import { prisma } from '../src/db'
import { amountBounds } from '../src/server/quiver/normalize'
import { favorableLabel } from '../src/server/scoring/alignment'
import type { Stance } from '../src/server/scoring/alignment'
import { WATCHLIST_INDUSTRIES, WATCHLIST_INDUSTRY_LABELS } from '../src/lib/watchlist-industries'
import type { WatchlistIndustry } from '../src/lib/watchlist-industries'

function isoWeekStartUtc(ms: number): number {
  const d = new Date(ms)
  const day = d.getUTCDay()
  const offset = day === 0 ? -6 : 1 - day
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offset)
}

async function main() {
  const bioguideId = 'W000798'
  const rep = await prisma.representative.findUnique({
    where: { bioguideId },
    select: { id: true, name: true },
  })
  if (!rep) throw new Error('no rep')

  const trades = await prisma.stockTrade.findMany({
    where: { representativeId: rep.id, watchlistIndustry: { not: null } },
    orderBy: { tradeDate: 'asc' },
  })
  console.log('mapped', trades.length)

  const votes = await prisma.representativeVote.findMany({
    where: {
      representativeId: rep.id,
      bill: { OR: [{ watchlistIndustry: { not: null } }, { stances: { some: {} } }] },
    },
    include: { bill: { include: { stances: true } } },
    orderBy: { votedAt: 'asc' },
  })
  console.log('votes', votes.length)

  for (const industry of WATCHLIST_INDUSTRIES) {
    const industryTrades = trades.filter((t) => t.watchlistIndustry === industry)
    const bills = []
    const seen = new Set<string>()
    for (const v of votes) {
      const stanceRow = v.bill.stances.find((s) => s.watchlistIndustry === industry)
      const isRelevant = v.bill.watchlistIndustry === industry || stanceRow != null
      if (!isRelevant || seen.has(v.bill.id)) continue
      seen.add(v.bill.id)
      bills.push({
        title: v.bill.title.slice(0, 40),
        intro: v.bill.introducedAt,
        voted: v.votedAt,
        fav: favorableLabel((stanceRow?.stance ?? null) as Stance | null, v.voteCast),
      })
    }
    if (industryTrades.length === 0 && bills.length === 0) continue
    console.log(industry, {
      label: WATCHLIST_INDUSTRY_LABELS[industry as WatchlistIndustry],
      trades: industryTrades.length,
      bills: bills.length,
      dirs: industryTrades.map((t) => t.direction),
      mids: industryTrades.map((t) => amountBounds(t.amountRange).mid),
      weeks: [...new Set(industryTrades.map((t) => isoWeekStartUtc(t.tradeDate.getTime())))],
    })
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
