import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'

export const getTrades = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true },
    })
    if (!rep) return []

    const trades = await prisma.stockTrade.findMany({
      where: { representativeId: rep.id },
      orderBy: { tradeDate: 'desc' },
    })

    return trades.map((t) => ({
      ...t,
      tradeDate: t.tradeDate.toISOString(),
    }))
  })
