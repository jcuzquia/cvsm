import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { syncFundingForRepresentative } from '#/server/fec/funding-sync'

export const getFunding = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true, fecCandidateId: true, lastSyncedFinanceAt: true },
    })
    if (!rep) return { sources: [], currentCycle: 0, previousCycle: 0 }

    // Sync in background — errors are caught so the card always returns
    try {
      await syncFundingForRepresentative(rep.id, rep.fecCandidateId)
    } catch (e) {
      console.error('[funding-sync] failed for', data.bioguideId, e)
    }

    const sources = await prisma.fundingSource.findMany({
      where: { representativeId: rep.id },
      orderBy: [{ electionCycle: 'desc' }, { amount: 'desc' }],
    })

    const cycles = [...new Set(sources.map((s) => s.electionCycle))].sort(
      (a, b) => b - a,
    )

    return {
      sources: sources.map((s) => ({ ...s, amount: s.amount.toString() })),
      currentCycle: cycles[0] ?? 0,
      previousCycle: cycles[1] ?? 0,
    }
  })
