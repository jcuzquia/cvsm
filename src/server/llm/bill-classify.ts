import { generateText } from 'ai'
import { openai } from '@ai-sdk/openai'
import { prisma } from '#/db'
import { getWatchlistIndustriesForPolicyArea } from '#/server/scoring/policy-area-mapping'
import { fetchBillSummaryCrs } from '#/server/congress/congress-api'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'

// Bill ids are `TYPE-NUMBER-CONGRESS` (e.g. "HR-123-119"). Split back into the
// coordinates the Congress.gov API needs.
function parseBillId(
  billId: string,
): { type: string; number: string; congress: number } | null {
  const m = billId.match(/^([A-Za-z]+)-(\d+)-(\d+)$/)
  if (!m) return null
  return { type: m[1], number: m[2], congress: Number(m[3]) }
}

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

// Foreign-interest / ideological PACs (e.g. Pro-Israel PACs) are not commercial
// industries: no bill moves their "revenue, costs, or market position", so the
// commercial Central Mechanism Test below always resolves them to neutral. They
// buy a *foreign-policy agenda*, so they get a policy-alignment test instead.
const POLICY_ALIGNMENT_INDUSTRIES = new Set<WatchlistIndustry>(['pro-israel-pacs'])

function classificationPrompt(
  label: string,
  industry: WatchlistIndustry,
  title: string,
  policyArea: string | null,
  summary: string | null,
): string {
  const header = `You are classifying US legislation for a political accountability tool that detects whether industry money may be swaying votes.

Bill: "${title}"
${policyArea ? `Policy area: ${policyArea}` : ''}
${summary ? `Official summary: ${summary}` : ''}`

  const footer = `Respond in exactly this format (two lines, no extra text):
STANCE: pro|anti|neutral
REASON: one sentence naming the central mechanism (for pro/anti) or why the impact is incidental/absent (for neutral)`

  // Policy-Alignment Test — for agenda-driven PACs whose interest is a foreign /
  // ideological policy direction, not a revenue stream. "Pro-Israel PACs" want
  // the US to back Israel militarily and diplomatically and to pressure its
  // adversaries (notably Iran); score the bill against THAT agenda.
  if (POLICY_ALIGNMENT_INDUSTRIES.has(industry)) {
    return `${header}

Question: Does this bill ADVANCE or SET BACK the foreign-policy agenda that ${label} advocate — i.e. stronger US military/diplomatic backing of Israel and pressure on its adversaries (especially Iran)?

- "pro": the bill advances that agenda (e.g. sanctions on Iran or its proxies, military/security aid to Israel, authorizing or sustaining US force against Israel's adversaries, arms sales to Israel).
- "anti": the bill sets back that agenda (e.g. withdrawing or restricting US forces engaged against Iran or its proxies, blocking arms sales to Israel, cutting or conditioning aid to Israel, easing sanctions on Iran).
- "neutral": the bill has no real bearing on that agenda — DEFAULT TO THIS when unsure.

Judge the bill's operative effect on the agenda, NOT its stated purpose. A War Powers resolution removing US Armed Forces from hostilities with Iran SETS BACK the agenda (anti), even though its stated purpose is limiting unauthorized war.

${footer}`
  }

  // Central Mechanism Test (ADR 0008): a bill is pro/anti only when moving this
  // industry's money is a *central mechanism* of the bill, not an incidental
  // side effect of a bill whose mechanism is something else. This is
  // deliberately NOT a stated-purpose test — capture votes are usually dressed
  // in public-interest language. Default hard to neutral.
  return `${header}

Question: Is changing the ${label} industry's revenue, costs, or market position a CENTRAL MECHANISM of this bill — i.e. one of the things the bill actually operates through — or merely an incidental side effect of a bill whose real mechanism is something else?

- "pro": a central mechanism of the bill benefits the ${label} industry (e.g. subsidies, contracts, deregulation, liability shields, tax breaks for it).
- "anti": a central mechanism of the bill harms the ${label} industry (e.g. taxes, fee caps, new regulation, removing its protections).
- "neutral": the bill's mechanism is something else and any effect on the ${label} industry is incidental — DEFAULT TO THIS when unsure.

Judge the bill's operative mechanism, NOT its stated purpose. A defense appropriations bill directs defense-industry revenue (central → pro for defense) even though its stated purpose is "national security". A bill that protects crime victims but happens to impose compliance costs on tech platforms is neutral for tech — the cost is incidental to the victim-protection mechanism.

${footer}`
}

async function classifyBillForIndustry(
  billId: string,
  title: string,
  policyArea: string | null,
  summary: string | null,
  industry: WatchlistIndustry,
): Promise<void> {
  const label = WATCHLIST_INDUSTRY_LABELS[industry]
  try {
    const { text } = await generateText({
      model: openai('gpt-4o-mini'),
      prompt: classificationPrompt(label, industry, title, policyArea, summary),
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

  // Prefer the official CRS summary (ADR 0008): a neutral, factual description
  // rich enough for the Central Mechanism Test. Fetch and cache once. Fall back
  // to the older self-generated one-liner only when no CRS summary exists yet.
  let summaryCrs = bill.summaryCrs
  if (!summaryCrs) {
    const coords = parseBillId(billId)
    if (coords) {
      summaryCrs = await fetchBillSummaryCrs(coords.congress, coords.type, coords.number)
      if (summaryCrs) {
        await prisma.bill.update({ where: { id: billId }, data: { summaryCrs } })
      }
    }
  }

  let summaryLlm = bill.summaryLlm
  if (!summaryLlm && !summaryCrs) {
    summaryLlm = await generateBillSummary(bill.title, bill.policyArea)
    if (summaryLlm) {
      await prisma.bill.update({ where: { id: billId }, data: { summaryLlm } })
    }
  }
  const summary = summaryCrs ?? summaryLlm

  const relevantIndustries = getWatchlistIndustriesForPolicyArea(bill.policyArea)
  const classified = new Set(bill.stances.map((s) => s.watchlistIndustry))

  for (const industry of relevantIndustries) {
    if (classified.has(industry)) continue
    await classifyBillForIndustry(billId, bill.title, bill.policyArea, summary, industry)
  }
}
