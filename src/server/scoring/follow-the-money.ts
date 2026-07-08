import { prisma } from '#/db'
import { WATCHLIST_INDUSTRIES  } from '#/lib/watchlist-industries'
import type {WatchlistIndustry} from '#/lib/watchlist-industries';
import { getCycleWeight, getCurrentCycle } from './cycle-weights'
import { summarizeAlignment  } from './alignment'
import type {Stance} from './alignment';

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
  // Full-career (unweighted) money + the set of cycles funded, for Donor
  // Relationship Durability. Unlike Network Money Deployed (recency-weighted to
  // stay commensurate with the current-Congress vote record), durability spans
  // the entire career — a persistent relationship is the capture signal. ADR 0006.
  const careerByIndustry = new Map<WatchlistIndustry, { total: number; cycles: Set<number> }>()
  for (const src of fundingSources) {
    const slug = labelToSlug.get(src.industryName)
    if (!slug) continue
    const amount = Number(src.amount)

    // Durability: every cycle, unweighted.
    const c = careerByIndustry.get(slug) ?? { total: 0, cycles: new Set<number>() }
    c.total += amount
    if (amount > 0) c.cycles.add(src.electionCycle)
    careerByIndustry.set(slug, c)

    // Network Money Deployed: recency-weighted.
    const weight = getCycleWeight(src.electionCycle)
    if (weight === 0) continue
    const m = moneyByIndustry.get(slug) ?? { direct: 0, bundled: 0, ie: 0 }
    const weighted = amount * weight
    if (src.contributionType === 'bundled') m.bundled += weighted
    else if (src.contributionType === 'independent_expenditure') m.ie += weighted
    else m.direct += weighted
    moneyByIndustry.set(slug, m)
  }

  // Longest run of consecutive (2-year) cycles for a funded set.
  function durabilityOf(cycles: Set<number>) {
    const sorted = [...cycles].sort((a, b) => a - b)
    let longest = 0, cur = 0, prev = -99
    for (const cyc of sorted) {
      cur = cyc === prev + 2 ? cur + 1 : 1
      longest = Math.max(longest, cur)
      prev = cyc
    }
    return {
      activeCycles: sorted.length,
      longestStreak: longest,
      firstCycle: sorted[0] ?? null,
      lastCycle: sorted[sorted.length - 1] ?? null,
    }
  }

  // --- Votes with their per-industry stance ---
  const votes = await prisma.representativeVote.findMany({
    where: { representativeId },
    include: {
      bill: {
        // Stance rows drive both relevance (which industries the vote counts
        // toward) and direction (pro/anti/neutral) — ADR 0009.
        include: { stances: true },
      },
    },
  })

  // Group countable votes per industry: { stance, voteCast }
  const votesByIndustry = new Map<
    WatchlistIndustry,
    Array<{ stance: Stance | null; voteCast: string }>
  >()
  for (const vote of votes) {
    // Relevance is stance-driven (ADR 0009): a vote counts toward an industry
    // iff the bill carries a BillIndustryStance for it. The stage-2 mapping
    // emits a row (incl. neutral) for every industry the bill implicates, so the
    // stance rows are the relevance set — the static policy-area map is retired.
    for (const s of vote.bill.stances) {
      const industry = s.watchlistIndustry as WatchlistIndustry
      const arr = votesByIndustry.get(industry) ?? []
      arr.push({ stance: s.stance as Stance, voteCast: vote.voteCast })
      votesByIndustry.set(industry, arr)
    }
  }

  // --- Compute and upsert per industry ---
  for (const slug of WATCHLIST_INDUSTRIES) {
    const money = moneyByIndustry.get(slug) ?? { direct: 0, bundled: 0, ie: 0 }
    const total = money.direct + money.bundled + money.ie
    const career = careerByIndustry.get(slug) ?? { total: 0, cycles: new Set<number>() }
    const dur = durabilityOf(career.cycles)
    const perCycleAvg = dur.activeCycles ? Math.round(career.total / dur.activeCycles) : 0
    const industryVotes = votesByIndustry.get(slug) ?? []
    const { countableVotes, favorableVotes, alignmentRate, hasSufficientRecord } =
      summarizeAlignment(industryVotes)

    // Skip industries with neither money (any cycle) nor any countable votes.
    if (career.total === 0 && countableVotes === 0) continue

    // $/favorable vote is only meaningful once the record clears the floor — it
    // draws on the same sparse sample as the alignment rate.
    const dollarPerFavorableVote =
      hasSufficientRecord && favorableVotes > 0 ? Math.round(total / favorableVotes) : null

    const fields = {
      countableVotes,
      favorableVotes,
      alignmentRate,
      moneyDirect: BigInt(Math.round(money.direct)),
      moneyBundled: BigInt(Math.round(money.bundled)),
      moneyIE: BigInt(Math.round(money.ie)),
      networkMoneyDeployed: BigInt(Math.round(total)),
      dollarPerFavorableVote:
        dollarPerFavorableVote != null ? BigInt(dollarPerFavorableVote) : null,
      careerTotal: BigInt(Math.round(career.total)),
      activeCycles: dur.activeCycles,
      longestStreak: dur.longestStreak,
      perCycleAvg: BigInt(perCycleAvg),
      firstCycle: dur.firstCycle,
      lastCycle: dur.lastCycle,
      computedAt: new Date(),
    }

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
        ...fields,
      },
      update: fields,
    })
  }
}
