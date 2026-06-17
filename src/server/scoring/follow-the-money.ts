import { prisma } from '#/db'
import { WATCHLIST_INDUSTRIES, type WatchlistIndustry } from '#/lib/watchlist-industries'
import { getWatchlistIndustriesForPolicyArea } from './policy-area-mapping'
import { getCycleWeight, getCurrentCycle } from './cycle-weights'
import { summarizeAlignment, type Stance } from './alignment'

/**
 * The Follow the Money Score is a DIRECTIONAL within-rep signal (see ADR 0005):
 * it juxtaposes how a Member voted on industry-relevant bills (the Alignment
 * Rate) against the total money the industry deployed around their seat
 * (Network Money Deployed). It is no longer a funding-magnitude number — money
 * alone, with no supporting voting record, yields "insufficient voting record",
 * not a high score.
 *
 *   alignmentRate         = favorableVotes / countableVotes  (null if < floor)
 *   networkMoneyDeployed  = cycle-weighted sum of direct + bundled + supportive IE
 *   dollarPerFavorableVote = networkMoneyDeployed / favorableVotes
 *
 * Direction comes from AI bill classification stored in BillIndustryStance; a
 * vote is favorable if Yea-on-pro or Nay-on-anti.
 */
export async function computeScoresForRepresentative(
  representativeId: number,
): Promise<void> {
  const currentCycle = getCurrentCycle()
  const { WATCHLIST_INDUSTRY_LABELS } = await import('#/lib/watchlist-industries')

  // --- Network Money Deployed per industry, itemized by stream ---
  // Includes every contribution stream now (direct hard money, bundled/conduit,
  // and supportive independent expenditures), cycle-weighted.
  const fundingSources = await prisma.fundingSource.findMany({
    where: { representativeId, isWatchlist: true },
  })

  const labelToSlug = new Map<string, WatchlistIndustry>()
  for (const slug of WATCHLIST_INDUSTRIES) {
    labelToSlug.set(WATCHLIST_INDUSTRY_LABELS[slug], slug)
  }

  type Money = { direct: number; bundled: number; ie: number }
  const moneyByIndustry = new Map<WatchlistIndustry, Money>()
  for (const src of fundingSources) {
    const weight = getCycleWeight(src.electionCycle)
    if (weight === 0) continue
    const slug = labelToSlug.get(src.industryName)
    if (!slug) continue
    const m = moneyByIndustry.get(slug) ?? { direct: 0, bundled: 0, ie: 0 }
    const amount = Number(src.amount) * weight
    if (src.contributionType === 'bundled') m.bundled += amount
    else if (src.contributionType === 'independent_expenditure') m.ie += amount
    else m.direct += amount
    moneyByIndustry.set(slug, m)
  }

  // --- Votes with their per-industry stance ---
  const votes = await prisma.representativeVote.findMany({
    where: { representativeId },
    include: {
      bill: {
        include: { stances: true },
        // policyArea drives industry relevance; stances carry direction.
      },
    },
  })

  // Group countable votes per industry: { stance, voteCast }
  const votesByIndustry = new Map<
    WatchlistIndustry,
    Array<{ stance: Stance | null; voteCast: string }>
  >()
  for (const vote of votes) {
    const industries = vote.bill.watchlistIndustry
      ? [vote.bill.watchlistIndustry as WatchlistIndustry]
      : getWatchlistIndustriesForPolicyArea(vote.bill.policyArea)
    for (const industry of industries) {
      const stance = (vote.bill.stances.find((s) => s.watchlistIndustry === industry)?.stance ??
        null) as Stance | null
      const arr = votesByIndustry.get(industry) ?? []
      arr.push({ stance, voteCast: vote.voteCast })
      votesByIndustry.set(industry, arr)
    }
  }

  // --- Compute and upsert per industry ---
  for (const slug of WATCHLIST_INDUSTRIES) {
    const money = moneyByIndustry.get(slug) ?? { direct: 0, bundled: 0, ie: 0 }
    const total = money.direct + money.bundled + money.ie
    const industryVotes = votesByIndustry.get(slug) ?? []
    const { countableVotes, favorableVotes, alignmentRate, hasSufficientRecord } =
      summarizeAlignment(industryVotes)

    // Skip industries with neither money nor any countable votes — nothing to show.
    if (total === 0 && countableVotes === 0) continue

    // $/favorable vote is only meaningful once the record clears the floor — it
    // draws on the same sparse sample as the alignment rate.
    const dollarPerFavorableVote =
      hasSufficientRecord && favorableVotes > 0 ? Math.round(total / favorableVotes) : null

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
        cycle: currentCycle,
        countableVotes,
        favorableVotes,
        alignmentRate,
        moneyDirect: BigInt(Math.round(money.direct)),
        moneyBundled: BigInt(Math.round(money.bundled)),
        moneyIE: BigInt(Math.round(money.ie)),
        networkMoneyDeployed: BigInt(Math.round(total)),
        dollarPerFavorableVote:
          dollarPerFavorableVote != null ? BigInt(dollarPerFavorableVote) : null,
        computedAt: new Date(),
      },
      update: {
        countableVotes,
        favorableVotes,
        alignmentRate,
        moneyDirect: BigInt(Math.round(money.direct)),
        moneyBundled: BigInt(Math.round(money.bundled)),
        moneyIE: BigInt(Math.round(money.ie)),
        networkMoneyDeployed: BigInt(Math.round(total)),
        dollarPerFavorableVote:
          dollarPerFavorableVote != null ? BigInt(dollarPerFavorableVote) : null,
        computedAt: new Date(),
      },
    })
  }
}
