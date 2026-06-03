import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'

export const getSummary = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
      select: { id: true },
    })
    if (!rep) return null

    const summary = await prisma.llmSummary.findUnique({
      where: { representativeId: rep.id },
    })
    if (!summary) return null

    return {
      content: summary.content as {
        workingOn: string[]
        whoFundsThem: string[]
        whatTheyOwn: string[]
        thePattern: string
      },
      generatedAt: summary.generatedAt.toISOString(),
    }
  })
