import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { syncFundingForRepresentative, isSyncInProgress } from '#/server/fec/funding-sync'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'

export const getFunding = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true, fecCandidateId: true, lastSyncedFinanceAt: true },
    })
    if (!rep) return { sources: [], contributors: {}, currentCycle: 0, previousCycle: 0, syncing: false }

    const sources = await prisma.fundingSource.findMany({
      where: { representativeId: rep.id },
      orderBy: [{ electionCycle: 'desc' }, { amount: 'desc' }],
    })

    // Per-PAC detail for the drill-down, keyed by industry *label* (to match the
    // FundingSource.industryName the UI groups by) → sorted contributor lines.
    const contributorRows = await prisma.fundingContributor.findMany({
      where: { representativeId: rep.id },
      orderBy: { amount: 'desc' },
    })
    const contributors: Record<
      string,
      Array<{ committeeName: string; contributionType: string; amount: string; cycle: number }>
    > = {}
    for (const c of contributorRows) {
      const label =
        WATCHLIST_INDUSTRY_LABELS[c.industry as keyof typeof WATCHLIST_INDUSTRY_LABELS] ??
        c.industry
      ;(contributors[label] ??= []).push({
        committeeName: c.committeeName,
        contributionType: c.contributionType,
        amount: c.amount.toString(),
        cycle: c.electionCycle,
      })
    }

    const isStale =
      !rep.lastSyncedFinanceAt ||
      Date.now() - rep.lastSyncedFinanceAt.getTime() > 7 * 24 * 60 * 60 * 1000

    // Fire sync in the background — never block the response.
    // The client polls (refetchInterval) until syncing = false and data appears.
    if (isStale) {
      syncFundingForRepresentative(rep.id, rep.fecCandidateId).catch((e) =>
        console.error('[funding-sync] failed for', data.bioguideId, e),
      )
    }

    const cycles = [...new Set(sources.map((s) => s.electionCycle))].sort(
      (a, b) => b - a,
    )

    return {
      sources: sources.map((s) => ({ ...s, amount: s.amount.toString() })),
      contributors,
      currentCycle: cycles[0] ?? 0,
      previousCycle: cycles[1] ?? 0,
      syncing: isSyncInProgress(rep.id),
    }
  })
