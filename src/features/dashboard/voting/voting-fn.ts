import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { syncVotesForRepresentative } from '#/server/congress/vote-sync'
import { enrichBillIfNeeded } from '#/server/llm/bill-classify'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'
import { getCycleWeight } from '#/server/scoring/cycle-weights'
import { summarizeAlignment, favorableLabel  } from '#/server/scoring/alignment'
import type {Stance} from '#/server/scoring/alignment';

export const getVotes = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true, lastSyncedVotesAt: true },
    })
    if (!rep) return []

    try {
      await syncVotesForRepresentative(rep.id, data.bioguideId)
    } catch (e) {
      console.error('[vote-sync] failed for', data.bioguideId, e)
    }

    const votes = await prisma.representativeVote.findMany({
      where: { representativeId: rep.id },
      include: { bill: true },
      orderBy: { votedAt: 'desc' },
      take: 20,
    })

    return votes.map((v) => ({
      id: v.id,
      voteCast: v.voteCast,
      partyVote: v.partyVote,
      votedAt: v.votedAt.toISOString(),
      bill: {
        id: v.bill.id,
        title: v.bill.title,
        policyArea: v.bill.policyArea,
        watchlistIndustry: v.bill.watchlistIndustry,
        summaryLlm: v.bill.summaryLlm,
      },
    }))
  })

export const getVotesByIndustry = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string(), watchlistIndustry: z.string() }))
  .handler(async ({ data }) => {
    const industry = data.watchlistIndustry as WatchlistIndustry

    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true, chamber: true },
    })
    if (!rep) return { chamber: 'house', hasSyncedVotes: false, votes: [], alignmentRate: null, dollarPerFavorableVote: null }

    try {
      await syncVotesForRepresentative(rep.id, data.bioguideId)
    } catch (e) {
      console.error('[vote-sync] failed for', data.bioguideId, e)
    }

    const totalVotes = await prisma.representativeVote.count({
      where: { representativeId: rep.id },
    })

    const fetchVotes = () =>
      prisma.representativeVote.findMany({
        where: {
          representativeId: rep.id,
          // Relevance is stance-driven (ADR 0009): a vote appears under an
          // industry iff the bill carries a stance for it. The legacy single
          // `watchlistIndustry` field is kept as an OR so pre-classification
          // bills still surface (and get self-healed below).
          bill: {
            OR: [
              { watchlistIndustry: industry },
              { stances: { some: { watchlistIndustry: industry } } },
            ],
          },
        },
        include: {
          bill: {
            include: { stances: { where: { watchlistIndustry: industry } } },
          },
        },
        orderBy: { votedAt: 'desc' },
      })

    let votes = await fetchVotes()

    // Self-healing backfill: classify any matched bill that predates the
    // classification code (missing summary or this industry's stance). This
    // is decoupled from the vote-fetch staleness gate so existing data gets
    // enriched on first drill-down open.
    const needsEnrich = votes.filter(
      (v) => v.bill.stances.length === 0 || !v.bill.summaryLlm,
    )
    if (needsEnrich.length > 0) {
      for (const v of needsEnrich) {
        try {
          await enrichBillIfNeeded(v.bill.id)
        } catch (e) {
          console.error('[bill-enrich] failed for', v.bill.id, e)
        }
      }
      votes = await fetchVotes()
    }

    // Network Money Deployed for this industry: all streams (direct + bundled +
    // supportive IE), cycle-weighted.
    const industryLabel = WATCHLIST_INDUSTRY_LABELS[industry]
    const fundingSources = await prisma.fundingSource.findMany({
      where: { representativeId: rep.id, industryName: industryLabel, isWatchlist: true },
    })
    const networkMoneyDeployed = fundingSources.reduce(
      (sum, s) => sum + Number(s.amount) * getCycleWeight(s.electionCycle),
      0,
    )

    // Directional alignment via the shared helper (single source of truth with
    // the stored Follow the Money Score).
    const { countableVotes, favorableVotes, alignmentRate, hasSufficientRecord } =
      summarizeAlignment(
        votes.map((v) => ({ stance: (v.bill.stances[0]?.stance ?? null) as Stance | null, voteCast: v.voteCast })),
      )

    const dollarPerFavorableVote =
      hasSufficientRecord && favorableVotes > 0
        ? Math.round(networkMoneyDeployed / favorableVotes)
        : null

    return {
      chamber: rep.chamber,
      hasSyncedVotes: totalVotes > 0,
      hasSufficientRecord,
      // alignmentRate is a 0..1 fraction (null below the floor); UI formats it.
      alignmentRate,
      countableVotes,
      favorableVotes,
      networkMoneyDeployed,
      dollarPerFavorableVote,
      votes: votes.map((v) => ({
        id: v.id,
        voteCast: v.voteCast,
        votedAt: v.votedAt.toISOString(),
        favorable: favorableLabel((v.bill.stances[0]?.stance ?? null) as Stance | null, v.voteCast),
        stanceReason: v.bill.stances[0]?.reason ?? null,
        bill: {
          id: v.bill.id,
          title: v.bill.title,
          summaryLlm: v.bill.summaryLlm,
        },
      })),
    }
  })
