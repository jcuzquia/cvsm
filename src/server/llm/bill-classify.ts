import { generateObject, generateText, jsonSchema } from 'ai'
import { openai } from '@ai-sdk/openai'
import { z } from 'zod'
import { prisma } from '#/db'
import { fetchBillSummaryCrs } from '#/server/congress/congress-api'
import { WATCHLIST_INDUSTRIES, WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import type { WatchlistIndustry } from '#/lib/watchlist-industries'

// gpt-5-mini for both stages (ADR 0009). The subtle Central-Mechanism reading
// now runs once per bill (stage 1), so the model upgrade ADR 0008 couldn't
// afford at N-per-bill is affordable here.
const MODEL = openai('gpt-5-mini')

// AI SDK v4's generateObject converts a Zod schema internally, but that path is
// broken for Zod v4 (it emits a JSON schema with no top-level "type"). So we
// convert with Zod 4's native z.toJSONSchema and hand the SDK a ready JSON
// schema via jsonSchema(), which it passes straight through to OpenAI.
function aiSchema<T>(schema: z.ZodType<T>) {
  return jsonSchema<T>(z.toJSONSchema(schema) as unknown as Parameters<typeof jsonSchema>[0])
}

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
      model: MODEL,
      prompt: `Summarize this US legislation in one plain-English sentence without jargon: "${title}"${policyArea ? ` (Policy area: ${policyArea})` : ''}. Respond with only the sentence, no quotes.`,
    })
    return text.trim() || null
  } catch {
    return null
  }
}

// --- Stage 1: the industry-agnostic Bill Mechanism Profile (ADR 0009) -------
//
// Extracted once per bill and cached on Bill.mechanismProfile. It NEVER names a
// Watchlist Industry — it describes what the bill does to the economy and to US
// foreign policy in plain terms. The subtle Central-Mechanism judgment (is a
// money effect *central* or *incidental*?) is made here, once, in the `central`
// flag. Two first-class dimensions:
//   - `mechanisms[].economicEffects` feeds the 6 commercial buckets.
//   - `foreignPolicyAgenda` feeds pro-israel-pacs via the Policy-Alignment Test.
const MechanismProfileSchema = z.object({
  mechanisms: z
    .array(
      z.object({
        description: z.string().describe('One concrete lever the bill pulls, in plain English.'),
        central: z
          .boolean()
          .describe(
            'True if this is one of the operative mechanisms the bill actually works through; false if it is an incidental side effect of a bill whose real mechanism is something else.',
          ),
        economicEffects: z
          .array(
            z.object({
              sector: z
                .string()
                .describe('The economic sector or industry whose revenue, costs, or market position this moves (plain terms, NOT a fixed category).'),
              direction: z.enum(['benefits', 'harms']),
            }),
          )
          .describe('Whose money this mechanism moves, and which way. Empty if none.'),
      }),
    )
    .describe('The operative mechanisms of the bill.'),
  foreignPolicyAgenda: z
    .object({
      effect: z
        .enum(['advance', 'setback', 'none'])
        .describe(
          "The bill's operative effect on US military/diplomatic backing of Israel and pressure on its adversaries (especially Iran) — advance, setback, or none. Judge operative effect, not stated purpose.",
        ),
      detail: z.string().describe('One sentence naming the effect, or why there is none.'),
    })
    .describe('Foreign-policy-agenda dimension, judged independently of any economic effect.'),
})

type MechanismProfile = z.infer<typeof MechanismProfileSchema>

// Postgres jsonb rejects NUL (U+0000) and lone surrogates, which gpt-5-mini
// occasionally emits in a string field — that write throws "unsupported Unicode
// escape sequence" and the whole profile is lost. Scrub every string before the
// profile is cached. (The NUL matcher is built at runtime to keep a literal
// control char out of this source file.)
function scrubForJsonb<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_k, v) =>
      typeof v === 'string'
        ? v
            .replace(new RegExp(String.fromCharCode(0), 'g'), '')
            .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
        : v,
    ),
  ) as T
}

async function extractMechanismProfile(
  title: string,
  policyArea: string | null,
  summary: string | null,
): Promise<MechanismProfile | null> {
  try {
    const { object } = await generateObject({
      model: MODEL,
      schema: aiSchema(MechanismProfileSchema),
      prompt: `You are analyzing US legislation for a political accountability tool that detects whether industry money or foreign-policy interests may be swaying votes. Extract a neutral, structured profile of what this bill actually DOES — its operative mechanisms — without judging any specific PAC or industry.

Bill: "${title}"
${policyArea ? `Policy area: ${policyArea}` : ''}
${summary ? `Official summary: ${summary}` : ''}

For each mechanism, decide whether moving some sector's money is a CENTRAL mechanism of the bill (one of the things it actually operates through) or merely INCIDENTAL (a side effect of a bill whose real mechanism is something else). Judge operative mechanism, NOT stated purpose:
- A defense appropriations bill directs defense-industry revenue → central, benefits that sector, even though its stated purpose is "national security".
- A bill that protects crime victims but imposes compliance costs on tech platforms → that cost is INCIDENTAL to the victim-protection mechanism.

Separately, judge the bill's operative effect on the pro-Israel foreign-policy agenda (stronger US military/diplomatic backing of Israel, pressure on its adversaries, especially Iran) — advance, setback, or none. A War Powers resolution removing US forces from hostilities with Iran is a SETBACK even though its stated purpose is limiting unauthorized war. Default to "none" when there is no real bearing.`,
    })
    // generateObject types the result loosely; parse back to the typed profile,
    // then scrub NUL/lone-surrogates so the jsonb write can't fail.
    return scrubForJsonb(MechanismProfileSchema.parse(object))
  } catch {
    return null
  }
}

// --- Stage 2: map the profile onto the 7 Watchlist Industries (ADR 0009) ----
//
// One combined call. It reads the already-extracted profile and emits a stance
// for every industry the profile plausibly implicates — including `neutral` so
// the vote drill-down can show the full relevant record and relevance is
// derivable from stance rows (there is no policy-area prefilter anymore). It
// routes each bucket to its lens: the 6 commercial buckets read the economic
// effects via the Central Mechanism Test; pro-israel-pacs reads the
// foreign-policy-agenda dimension via the Policy-Alignment Test.
const StanceMappingSchema = z.object({
  stances: z.array(
    z.object({
      industry: z.enum(WATCHLIST_INDUSTRIES),
      stance: z.enum(['pro', 'anti', 'neutral']),
      reason: z
        .string()
        .describe('One sentence: the central mechanism (pro/anti) or why the effect is incidental/absent (neutral).'),
    }),
  ),
})

// pro-israel-pacs is not a commercial industry: no bill moves its revenue. It
// buys a foreign-policy agenda, so it reads the profile's agenda dimension.
const POLICY_ALIGNMENT_INDUSTRIES = new Set<WatchlistIndustry>(['pro-israel-pacs'])

function bucketDefinitions(): string {
  return WATCHLIST_INDUSTRIES.map((slug) => {
    const label = WATCHLIST_INDUSTRY_LABELS[slug]
    if (POLICY_ALIGNMENT_INDUSTRIES.has(slug)) {
      return `- "${slug}" (${label}): agenda-driven. "pro" if the bill ADVANCES stronger US military/diplomatic backing of Israel or pressure on its adversaries (esp. Iran); "anti" if it SETS BACK that agenda; "neutral" if no real bearing. Read the profile's foreignPolicyAgenda field.`
    }
    return `- "${slug}" (${label}): commercial. "pro" if a CENTRAL mechanism benefits this industry's revenue/costs/market position; "anti" if a central mechanism harms it; "neutral" if any effect is incidental or absent. Read the profile's mechanisms/economicEffects.`
  }).join('\n')
}

async function mapProfileToStances(
  billId: string,
  title: string,
  profile: MechanismProfile,
): Promise<void> {
  const { object } = await generateObject({
    model: MODEL,
    schema: aiSchema(StanceMappingSchema),
    prompt: `You are mapping a pre-extracted, industry-agnostic profile of a US bill onto a fixed list of watchlist industries for a political accountability tool.

Bill: "${title}"

Extracted mechanism profile (already judged for central vs incidental):
${JSON.stringify(profile, null, 2)}

Watchlist industries and how to judge each:
${bucketDefinitions()}

Output a stance for every watchlist industry that this profile PLAUSIBLY IMPLICATES — one whose money or agenda the bill touches at all, even if the conclusion is "neutral" (an incidental touch). OMIT industries the bill has no bearing on whatsoever. Use the "central" flags: an effect that is only central=false should resolve to "neutral". Do NOT re-judge the bill from scratch; trust the profile.`,
  })

  // Re-validate: the AI SDK's generateObject types the readonly-tuple enum
  // schema loosely (object: unknown), so parse it back to the typed shape.
  const { stances } = StanceMappingSchema.parse(object)
  for (const s of stances) {
    await prisma.billIndustryStance.upsert({
      where: { billId_watchlistIndustry: { billId, watchlistIndustry: s.industry } },
      create: { billId, watchlistIndustry: s.industry, stance: s.stance, reason: s.reason },
      update: { stance: s.stance, reason: s.reason },
    })
  }
}

// --- Orchestration ----------------------------------------------------------

export async function enrichBillIfNeeded(billId: string): Promise<void> {
  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: { stances: { select: { watchlistIndustry: true } } },
  })
  if (!bill) return

  // 1. Ensure a summary. Prefer the official CRS summary (neutral, factual, rich
  //    enough for mechanism extraction); fetch and cache once. Fall back to the
  //    self-generated one-liner only when no CRS summary exists.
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

  // 2. Ensure the Mechanism Profile (stage 1). Extract once, cache on Bill.
  //    Validate the cached value — a schema change or a bad write re-extracts.
  let profile = MechanismProfileSchema.safeParse(bill.mechanismProfile).data ?? null
  if (!profile) {
    profile = await extractMechanismProfile(bill.title, bill.policyArea, summary)
    if (profile) {
      await prisma.bill.update({ where: { id: billId }, data: { mechanismProfile: profile } })
    }
  }
  if (!profile) return

  // 3. Ensure stances (stage 2). Combined call, all buckets at once. Per-bill
  //    all-or-nothing: skip once any stance exists (the reclassify script clears
  //    them to force a re-map).
  if (bill.stances.length === 0) {
    await mapProfileToStances(billId, bill.title, profile)
  }
}
