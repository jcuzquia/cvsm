import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { amountBounds } from '#/server/quiver/normalize'
import { favorableLabel } from '#/server/scoring/alignment'
import type { Stance } from '#/server/scoring/alignment'
import { getCycleWeight } from '#/server/scoring/cycle-weights'
import { WATCHLIST_INDUSTRIES, WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'

/**
 * Data for the Trades Timeline Chart — the *timing* lens (wayfinder #7). For a
 * member, returns, per watchlist industry that has any trading OR voting
 * activity:
 *   - `points`: a stepped **cumulative net-flow** series (BUY adds, SELL
 *     subtracts, at each disclosure band's midpoint) inside a lower→upper
 *     **envelope** of accumulated disclosure uncertainty.
 *   - `candles`: per-ISO-week **candlesticks** on that same cumulative series —
 *     open/close = cumulative net-mid at week boundaries; high/low = envelope
 *     extrema touched that week; week BUY/SELL mids for share coloring.
 *   - `bills`: per-bill **intro→vote spans** (candlestick-style) for bills this
 *     member voted on, same-industry only, colored by Favorability.
 *
 * All industries ship in one payload so the segmented control switches with no
 * refetch. Same-industry only, by design: cross-industry timing coincidences are
 * exactly the false-positive noise this chart must avoid. Reads
 * `StockTrade.watchlistIndustry` (populated by the curated mapping, #8);
 * unmapped trades never appear. Uncapped — unlike `getVotes` (take: 20) — so the
 * full history plots.
 */

/** One vertex on a cumulative net-flow line. Dollar sums; `date` is epoch ms. */
export interface TimelinePoint {
  date: number
  netMid: number
  netLower: number
  netUpper: number
  ticker: string
  direction: string
  amountRange: string
}

/**
 * One ISO-week candlestick on the cumulative net-flow. `open`/`close` are the
 * running net-mid before the week's first trade and after its last; `low`/`high`
 * span the cumulative disclosure envelope extrema touched that week. `buyMid` /
 * `sellMid` are that week's unsigned disclosure midpoints (share of activity).
 */
export interface WeeklyCandle {
  weekStart: number
  open: number
  close: number
  low: number
  high: number
  buyMid: number
  sellMid: number
  totalMid: number
  tradeCount: number
}

/**
 * One bill this member voted on, as an intro→vote span for the event rail.
 * `introducedAt` may be null (vote-only tick). Colored by Favorability.
 */
export interface BillSpan {
  billId: string
  billTitle: string
  introducedAt: number | null
  votedAt: number
  favorable: 'yes' | 'no' | 'neutral'
  voteCast: string
}

export interface TimelineIndustry {
  industry: WatchlistIndustry
  label: string
  hasTrades: boolean
  hasVotes: boolean
}

export interface TradesTimeline {
  industries: TimelineIndustry[]
  defaultIndustry: WatchlistIndustry | null
  series: Record<
    string,
    { points: TimelinePoint[]; candles: WeeklyCandle[]; bills: BillSpan[] }
  >
}

const EMPTY: TradesTimeline = { industries: [], defaultIndustry: null, series: {} }

// Reverse of WATCHLIST_INDUSTRY_LABELS: FundingSource.industryName stores the
// human label, so map it back to the slug to rank funding by industry.
const LABEL_TO_SLUG = new Map<string, WatchlistIndustry>(
  WATCHLIST_INDUSTRIES.map((ind) => [WATCHLIST_INDUSTRY_LABELS[ind], ind]),
)

/** Monday 00:00 UTC of the ISO week containing `ms`. */
export function isoWeekStartUtc(ms: number): number {
  const d = new Date(ms)
  const day = d.getUTCDay() // 0=Sun … 6=Sat
  const offset = day === 0 ? -6 : 1 - day
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offset)
}

interface CandleAcc {
  weekStart: number
  open: number
  close: number
  low: number
  high: number
  buyMid: number
  sellMid: number
  totalMid: number
  tradeCount: number
}

export const getTradesTimeline = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }): Promise<TradesTimeline> => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true },
    })
    if (!rep) return EMPTY

    // Mapped trades only (curated ticker→industry filled watchlistIndustry).
    // No mapped trades in any watched industry ⇒ hide the whole panel (#7 spec).
    const trades = await prisma.stockTrade.findMany({
      where: { representativeId: rep.id, watchlistIndustry: { not: null } },
      orderBy: { tradeDate: 'asc' },
      select: {
        tradeDate: true,
        direction: true,
        amountRange: true,
        watchlistIndustry: true,
        ticker: true,
      },
    })
    if (trades.length === 0) return EMPTY

    // Every vote on a bill that carries an industry tag or any stance — the same
    // relevance predicate as getVotesByIndustry (ADR 0009), but across all
    // industries at once. Uncapped.
    const votes = await prisma.representativeVote.findMany({
      where: {
        representativeId: rep.id,
        bill: { OR: [{ watchlistIndustry: { not: null } }, { stances: { some: {} } }] },
      },
      include: { bill: { include: { stances: true } } },
      orderBy: { votedAt: 'asc' },
    })

    // Cycle-weighted funding per industry, to pick the default (top-funded that
    // also has ≥1 mapped trade).
    const fundingSources = await prisma.fundingSource.findMany({
      where: { representativeId: rep.id, isWatchlist: true },
      select: { industryName: true, amount: true, electionCycle: true },
    })
    const fundingBySlug = new Map<WatchlistIndustry, number>()
    for (const s of fundingSources) {
      const slug = LABEL_TO_SLUG.get(s.industryName)
      if (!slug) continue
      fundingBySlug.set(
        slug,
        (fundingBySlug.get(slug) ?? 0) + Number(s.amount) * getCycleWeight(s.electionCycle),
      )
    }

    const series: TradesTimeline['series'] = {}
    const industries: TimelineIndustry[] = []

    for (const industry of WATCHLIST_INDUSTRIES) {
      const industryTrades = trades.filter((t) => t.watchlistIndustry === industry)

      // Single pass: cumulative points + weekly candlesticks on the same series.
      let netMid = 0
      let netLower = 0
      let netUpper = 0
      const points: TimelinePoint[] = []
      const candles: WeeklyCandle[] = []
      let candle: CandleAcc | null = null

      for (const t of industryTrades) {
        const { lower, upper, mid } = amountBounds(t.amountRange)
        const weekStart = isoWeekStartUtc(t.tradeDate.getTime())
        const openBefore = netMid

        if (!candle || candle.weekStart !== weekStart) {
          if (candle) candles.push(candle)
          candle = {
            weekStart,
            open: openBefore,
            close: openBefore,
            low: openBefore,
            high: openBefore,
            buyMid: 0,
            sellMid: 0,
            totalMid: 0,
            tradeCount: 0,
          }
        }

        const sign = t.direction === 'BUY' ? 1 : -1
        // A SELL flips the interval: [-upper, -lower]. Take min/max so the
        // envelope's lower bound stays ≤ its upper bound as it accumulates.
        netMid += sign * mid
        netLower += sign > 0 ? lower : -upper
        netUpper += sign > 0 ? upper : -lower

        candle.close = netMid
        candle.low = Math.min(candle.low, netMid, netLower)
        candle.high = Math.max(candle.high, netMid, netUpper)
        if (t.direction === 'BUY') candle.buyMid += mid
        else candle.sellMid += mid
        candle.totalMid += mid
        candle.tradeCount += 1

        points.push({
          date: t.tradeDate.getTime(),
          netMid,
          netLower,
          netUpper,
          ticker: t.ticker,
          direction: t.direction,
          amountRange: t.amountRange,
        })
      }
      if (candle) candles.push(candle)

      // --- same-industry bill spans (voted bills only; one row per bill) ---
      const bills: BillSpan[] = []
      const seenBill = new Set<string>()
      for (const v of votes) {
        const stanceRow = v.bill.stances.find((s) => s.watchlistIndustry === industry)
        const isRelevant = v.bill.watchlistIndustry === industry || stanceRow != null
        if (!isRelevant || seenBill.has(v.bill.id)) continue
        seenBill.add(v.bill.id)
        bills.push({
          billId: v.bill.id,
          billTitle: v.bill.title,
          introducedAt: v.bill.introducedAt ? v.bill.introducedAt.getTime() : null,
          votedAt: v.votedAt.getTime(),
          favorable: favorableLabel((stanceRow?.stance ?? null) as Stance | null, v.voteCast),
          voteCast: v.voteCast,
        })
      }

      if (points.length === 0 && bills.length === 0) continue

      series[industry] = { points, candles, bills }
      industries.push({
        industry,
        label: WATCHLIST_INDUSTRY_LABELS[industry],
        hasTrades: points.length > 0,
        hasVotes: bills.length > 0,
      })
    }

    if (industries.length === 0) return EMPTY

    // Default = top-funded industry that also has ≥1 mapped trade; fall back to
    // the first tradeable industry, then the first with any activity.
    const tradeable = industries.filter((i) => i.hasTrades)
    const defaultIndustry =
      [...tradeable]
        .sort((a, b) => (fundingBySlug.get(b.industry) ?? 0) - (fundingBySlug.get(a.industry) ?? 0))
        .at(0)?.industry ??
      tradeable.at(0)?.industry ??
      industries[0].industry

    return { industries, defaultIndustry, series }
  })
