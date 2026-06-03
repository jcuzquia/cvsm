import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { syncVotesForRepresentative } from '#/server/congress/vote-sync'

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
