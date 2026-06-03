import { prisma } from '#/db'
import { WATCHLIST_INDUSTRIES, type WatchlistIndustry } from '#/lib/watchlist-industries'
import { getWatchlistIndustriesForPolicyArea } from './policy-area-mapping'
import { getCycleWeight, getCurrentCycle } from './cycle-weights'

/**
 * Score formula:
 *   funding_signal  = sum of cycle-weighted funding from this industry
 *                     (current cycle × 1.0, previous × 0.5)
 *   vote_signal     = count of votes cast on bills related to this industry
 *                     (proxy for legislative engagement with the industry)
 *   raw             = (funding_signal / 250_000) × (1 + vote_signal / 10)
 *   score           = min(100, round(raw × 100 / 3))
 *
 * A rep with $250K from pharma and 5 pharma-relevant votes scores ~50.
 * A rep with $500K from pharma and 10 pharma-relevant votes scores ~100.
 * A rep with no funding from an industry scores 0 regardless of votes.
 */
export async function computeScoresForRepresentative(
  representativeId: number,
): Promise<void> {
  const currentCycle = getCurrentCycle()

  // --- Funding signal per industry ---
  const fundingSources = await prisma.fundingSource.findMany({
    where: { representativeId, isWatchlist: true },
  })

  const fundingByIndustry = new Map<string, number>()
  for (const src of fundingSources) {
    const weight = getCycleWeight(src.electionCycle)
    if (weight === 0) continue
    const key = src.industryName
    fundingByIndustry.set(key, (fundingByIndustry.get(key) ?? 0) + Number(src.amount) * weight)
  }

  // Map industryName label → WatchlistIndustry slug
  const { WATCHLIST_INDUSTRY_LABELS } = await import('#/lib/watchlist-industries')
  const labelToSlug = new Map<string, WatchlistIndustry>()
  for (const slug of WATCHLIST_INDUSTRIES) {
    labelToSlug.set(WATCHLIST_INDUSTRY_LABELS[slug], slug)
  }

  // --- Vote signal per industry ---
  const votes = await prisma.representativeVote.findMany({
    where: { representativeId },
    include: { bill: { select: { policyArea: true, watchlistIndustry: true } } },
  })

  const voteCountByIndustry = new Map<WatchlistIndustry, number>()
  for (const vote of votes) {
    const industries = vote.bill.watchlistIndustry
      ? [vote.bill.watchlistIndustry as WatchlistIndustry]
      : getWatchlistIndustriesForPolicyArea(vote.bill.policyArea)

    for (const industry of industries) {
      voteCountByIndustry.set(industry, (voteCountByIndustry.get(industry) ?? 0) + 1)
    }
  }

  // --- Compute and upsert scores ---
  for (const slug of WATCHLIST_INDUSTRIES) {
    const label = WATCHLIST_INDUSTRY_LABELS[slug]
    const fundingSignal = fundingByIndustry.get(label) ?? 0
    if (fundingSignal === 0) continue

    const voteSignal = voteCountByIndustry.get(slug) ?? 0
    const raw = (fundingSignal / 250_000) * (1 + voteSignal / 10)
    const score = Math.min(100, Math.round((raw * 100) / 3))

    await prisma.followTheMoneyScore.upsert({
      where: {
        representativeId_industry_cycle: {
          representativeId,
          industry: slug,
          cycle: currentCycle,
        },
      },
      create: {
        representativeId,
        industry: slug,
        score,
        cycle: currentCycle,
        computedAt: new Date(),
      },
      update: { score, computedAt: new Date() },
    })
  }
}
