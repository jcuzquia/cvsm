import { generateText } from 'ai'
import { openai } from '@ai-sdk/openai'
import { prisma } from '#/db'
import { getWatchlistIndustriesForPolicyArea } from '#/server/scoring/policy-area-mapping'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'

async function generateBillSummary(title: string, policyArea: string | null): Promise<string | null> {
  try {
    const { text } = await generateText({
      model: openai('gpt-4o-mini'),
      prompt: `Summarize this US legislation in one plain-English sentence without jargon: "${title}"${policyArea ? ` (Policy area: ${policyArea})` : ''}. Respond with only the sentence, no quotes.`,
      maxTokens: 100,
    })
    return text.trim() || null
  } catch {
    return null
  }
}

async function classifyBillForIndustry(
  billId: string,
  title: string,
  summary: string | null,
  industry: WatchlistIndustry,
): Promise<void> {
  const label = WATCHLIST_INDUSTRY_LABELS[industry]
  try {
    const { text } = await generateText({
      model: openai('gpt-4o-mini'),
      prompt: `You are classifying US legislation for a political accountability tool.

Bill: "${title}"
${summary ? `Summary: ${summary}` : ''}

Would passing this bill primarily BENEFIT ("pro"), HARM ("anti"), or have NO MEANINGFUL IMPACT ("neutral") on the ${label} industry?

Respond in exactly this format (two lines, no extra text):
STANCE: pro|anti|neutral
REASON: one sentence explaining why`,
      maxTokens: 150,
    })

    const stanceMatch = text.match(/STANCE:\s*(pro|anti|neutral)/i)
    const reasonMatch = text.match(/REASON:\s*(.+)/i)
    if (!stanceMatch) return

    await prisma.billIndustryStance.upsert({
      where: { billId_watchlistIndustry: { billId, watchlistIndustry: industry } },
      create: {
        billId,
        watchlistIndustry: industry,
        stance: stanceMatch[1].toLowerCase(),
        reason: reasonMatch?.[1]?.trim() ?? '',
      },
      update: {
        stance: stanceMatch[1].toLowerCase(),
        reason: reasonMatch?.[1]?.trim() ?? '',
      },
    })
  } catch {
    // skipped — stale bills will be retried on next sync
  }
}

export async function enrichBillIfNeeded(billId: string): Promise<void> {
  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: { stances: { select: { watchlistIndustry: true } } },
  })
  if (!bill) return

  let summary = bill.summaryLlm
  if (!summary) {
    summary = await generateBillSummary(bill.title, bill.policyArea)
    if (summary) {
      await prisma.bill.update({ where: { id: billId }, data: { summaryLlm: summary } })
    }
  }

  const relevantIndustries = getWatchlistIndustriesForPolicyArea(bill.policyArea)
  const classified = new Set(bill.stances.map((s) => s.watchlistIndustry))

  for (const industry of relevantIndustries) {
    if (classified.has(industry)) continue
    await classifyBillForIndustry(billId, bill.title, summary, industry)
  }
}
