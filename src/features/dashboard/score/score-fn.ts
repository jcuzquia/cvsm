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
      orderBy: { score: 'desc' },
    })

    return scores.map((s) => ({
      ...s,
      label:
        WATCHLIST_INDUSTRY_LABELS[
          s.industry as keyof typeof WATCHLIST_INDUSTRY_LABELS
        ] ?? s.industry,
      computedAt: s.computedAt.toISOString(),
    }))
  })
