import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import { computeScoresForRepresentative } from '#/server/scoring/follow-the-money'

const STALENESS_MS = 24 * 60 * 60 * 1000 // 24 hours

export const getScores = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true },
    })
    if (!rep) return []

    // Recompute if no scores or any score is stale
    const existing = await prisma.followTheMoneyScore.findFirst({
      where: { representativeId: rep.id },
      orderBy: { computedAt: 'desc' },
      select: { computedAt: true },
    })

    const isStale =
      !existing ||
      Date.now() - existing.computedAt.getTime() > STALENESS_MS

    if (isStale) {
      try {
        await computeScoresForRepresentative(rep.id)
      } catch (e) {
        console.error('[score-compute] failed for', data.bioguideId, e)
      }
    }

    const scores = await prisma.followTheMoneyScore.findMany({
      where: { representativeId: rep.id },
    })

    // Sort: industries with an alignment verdict first (most favorable first),
    // then those with money but insufficient record — most entrenched (longest
    // donor-relationship streak) first, then by career total.
    const sorted = scores.sort((a, b) => {
      const aHas = a.alignmentRate != null
      const bHas = b.alignmentRate != null
      if (aHas !== bHas) return aHas ? -1 : 1
      if (aHas && bHas) return (b.alignmentRate ?? 0) - (a.alignmentRate ?? 0)
      if (a.longestStreak !== b.longestStreak) return b.longestStreak - a.longestStreak
      return Number(b.careerTotal) - Number(a.careerTotal)
    })

    return sorted.map((s) => ({
      id: s.id,
      industry: s.industry,
      label:
        WATCHLIST_INDUSTRY_LABELS[
          s.industry as keyof typeof WATCHLIST_INDUSTRY_LABELS
        ] ?? s.industry,
      cycle: s.cycle,
      countableVotes: s.countableVotes,
      favorableVotes: s.favorableVotes,
      alignmentRate: s.alignmentRate, // null = insufficient voting record
      moneyDirect: Number(s.moneyDirect),
      moneyBundled: Number(s.moneyBundled),
      moneyIE: Number(s.moneyIE),
      networkMoneyDeployed: Number(s.networkMoneyDeployed),
      dollarPerFavorableVote:
        s.dollarPerFavorableVote != null ? Number(s.dollarPerFavorableVote) : null,
      // Donor Relationship Durability (full-career, money-only).
      careerTotal: Number(s.careerTotal),
      activeCycles: s.activeCycles,
      longestStreak: s.longestStreak,
      perCycleAvg: Number(s.perCycleAvg),
      firstCycle: s.firstCycle,
      lastCycle: s.lastCycle,
      computedAt: s.computedAt.toISOString(),
    }))
  })
