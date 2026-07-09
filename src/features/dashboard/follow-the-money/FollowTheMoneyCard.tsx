import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getFunding } from '../funding/funding-fn'
import { getScores } from '../score/score-fn'
import { getVotesByIndustry } from '../voting/voting-fn'
import { congressBillUrl } from '#/lib/congress-bill-url'

// The Follow the Money card: one row per Watchlist Industry, joining the money
// (FundingSource → career total, Donor Relationship Durability, the PACs behind
// it) with the alignment verdict (FollowTheMoneyScore → Alignment Rate + the
// votes/favorability drill-down). The two are keyed 1:1 by industry label.
// See docs/adr/0011-merge-funding-and-follow-the-money-into-one-card.md.

const METHODOLOGY = `Follow the Money asks one question per industry: is industry money plausibly swaying this representative's votes?

It juxtaposes two things:
1. Alignment rate — of the votes that actually take a side on this industry's bills, what share favored the industry? Each bill is classified by AI as benefiting ("pro") or harming ("anti") the industry; a vote is Favorable if the rep voted Yea on a pro bill or Nay on an anti bill.
2. Network money deployed — the total the industry put around this seat: direct PAC contributions, bundled/conduit donations, and supportive outside spending (independent expenditures). This figure is recency-weighted, to stay commensurate with the current voting record.

3. Donor relationship durability — how persistently the industry has funded this representative across their whole FEC career: the career total, how many cycles it gave money, and its longest unbroken streak of consecutive cycles. A streak of 4+ consecutive cycles (8+ years) is marked "entrenched." A persistent, decades-long relationship is a stronger signal that votes track donor opinion than a single large but recent contribution — and unlike a raw dollar total, a streak can't be inflated by tenure alone (a freshman can't have one).

We only show an alignment rate once there are at least 4 votes that take a side. Below that the record is too thin to judge, so the row reads "insufficient voting record" and shows the money only — money alone is never treated as a voting verdict.

The "$ per favorable vote" figure is the deployed money divided by the favorable votes: what the industry's money works out to per vote it got.

Comparing this rep against peers who did NOT take the money ("abnormal vs. baseline") is coming once enough of the chamber's voting record is gathered. Today's rate is this representative's own pattern.`

function fmt(amount: string | number) {
  return '$' + Number(amount).toLocaleString()
}

function fmtCompact(amount: number) {
  if (amount >= 1_000_000) return '$' + (amount / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (amount >= 1_000) return '$' + Math.round(amount / 1_000) + 'K'
  return '$' + Math.round(amount)
}

type ScoreRow = Awaited<ReturnType<typeof getScores>>[number]

// ── Money & durability (money-only context on the row) ──────────────────────

type Durability = {
  activeCycles: number
  longestStreak: number
  firstCycle: number
  lastCycle: number
  perCycleAvg: number
}

// A durable, multi-cycle donor relationship — not a single big check — is the
// capture signal. 4+ consecutive cycles (8+ years) reads as "entrenched".
function DurabilityLine({ d }: { d: Durability }) {
  const entrenched = d.longestStreak >= 4
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-(--sea-ink-soft)">
      <span>
        {d.activeCycles} {d.activeCycles === 1 ? 'cycle' : 'cycles'} · {d.firstCycle}–{d.lastCycle}
      </span>
      <span>·</span>
      <span className={entrenched ? 'font-medium text-amber-700 dark:text-amber-400' : ''}>
        {entrenched ? `entrenched (${d.longestStreak}-cycle streak)` : `streak ${d.longestStreak}`}
      </span>
      <span>·</span>
      <span>~{fmtCompact(d.perCycleAvg)}/cycle</span>
    </div>
  )
}

function ScoreBar({ value, watchlist }: { value: number; watchlist: boolean }) {
  const width = Math.min(100, (value / 600000) * 100)
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-(--line)">
      <div
        className={`h-full rounded-full transition-all ${watchlist ? 'bg-amber-500' : 'bg-(--lagoon-deep)'}`}
        style={{ width: `${width}%` }}
      />
    </div>
  )
}

// Recency-weighted deployed money, itemized by stream. Lives in the votes
// section (next to "$ per favorable vote"), where this figure does its work —
// distinct from the collapsed row's full-career total.
function MoneyContext({ s }: { s: ScoreRow }) {
  const parts: string[] = []
  if (s.moneyDirect > 0) parts.push(`${fmtCompact(s.moneyDirect)} direct`)
  if (s.moneyBundled > 0) parts.push(`${fmtCompact(s.moneyBundled)} bundled`)
  if (s.moneyIE > 0) parts.push(`${fmtCompact(s.moneyIE)} outside spending`)
  return (
    <div className="text-xs text-(--sea-ink-soft)">
      <span className="font-medium text-(--sea-ink)">{fmtCompact(s.networkMoneyDeployed)}</span> deployed (recent)
      {parts.length > 0 && <span> · {parts.join(' · ')}</span>}
    </div>
  )
}

// ── Alignment verdict (the row's right-side headline) ───────────────────────

// Headline verdict for an industry row: an alignment rate when the record is
// deep enough, otherwise "insufficient record". Never a funding-magnitude score.
function AlignmentHeadline({ s }: { s: ScoreRow | undefined }) {
  if (!s) {
    return <div className="h-8 w-16 animate-pulse rounded bg-(--line)" />
  }
  if (s.alignmentRate == null) {
    return (
      <span className="rounded-md bg-(--chip-bg) px-2 py-1 text-xs font-medium text-(--sea-ink-soft)">
        Insufficient record
      </span>
    )
  }
  const pct = Math.round(s.alignmentRate * 100)
  // High favorable rate alongside industry money is the pattern worth flagging.
  const tone = pct >= 70 ? 'text-red-500' : pct >= 40 ? 'text-amber-500' : 'text-emerald-500'
  return (
    <div className="text-right">
      <div className={`text-2xl font-bold tabular-nums ${tone}`}>
        {pct}
        <span className="ml-1 text-xs font-normal text-(--sea-ink-soft)">% aligned</span>
      </div>
      <div className="text-[11px] text-(--sea-ink-soft)">
        {s.favorableVotes} of {s.countableVotes} favorable
      </div>
    </div>
  )
}

// ── PACs behind the money (drill-down section 1) ────────────────────────────

type Contributor = { committeeName: string; contributionType: string; amount: string; cycle: number }

function StreamBadge({ type }: { type: string }) {
  if (type === 'bundled')
    return (
      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        bundled
      </span>
    )
  if (type === 'independent_expenditure')
    return (
      <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-300">
        outside spending
      </span>
    )
  return null // direct — no badge
}

function PacList({ contributors }: { contributors: Contributor[] }) {
  const hasBundled = contributors.some((c) => c.contributionType === 'bundled')
  return (
    <div className="space-y-1.5 rounded-lg border border-(--line) bg-(--chip-bg) p-2.5">
      {contributors.map((c, i) => (
        <div key={i} className="flex items-center justify-between gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 text-(--sea-ink-soft)">
            <span className="truncate">{c.committeeName}</span>
            <StreamBadge type={c.contributionType} />
          </span>
          <span className="shrink-0 font-medium text-(--sea-ink)">{fmt(c.amount)}</span>
        </div>
      ))}
      {hasBundled && (
        <p className="pt-1 text-[11px] text-(--sea-ink-soft)">
          Bundled = individual donations earmarked through the PAC's conduit, not a single PAC check.
        </p>
      )}
    </div>
  )
}

// ── Votes on this industry's bills (drill-down section 2) ────────────────────

function VoteBadge({ vote }: { vote: string }) {
  const color =
    vote === 'Yea'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
      : vote === 'Nay'
        ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
        : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
  return (
    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${color}`}>{vote}</span>
  )
}

function FavorableBadge({ value }: { value: 'yes' | 'no' | 'neutral' }) {
  if (value === 'yes')
    return (
      <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
        Favorable
      </span>
    )
  if (value === 'no')
    return (
      <span className="rounded-md bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300">
        Unfavorable
      </span>
    )
  return (
    <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
      Neutral
    </span>
  )
}

function VoteDrillDown({ bioguideId, industry }: { bioguideId: string; industry: string }) {
  const { data: result, isPending } = useQuery({
    queryKey: ['votes-by-industry', bioguideId, industry],
    queryFn: () => getVotesByIndustry({ data: { bioguideId, watchlistIndustry: industry } }),
  })

  if (isPending) {
    return (
      <div className="mt-3 space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-(--line)" />
        ))}
      </div>
    )
  }

  const { chamber, hasSyncedVotes, votes, alignmentRate, dollarPerFavorableVote, favorableVotes, countableVotes } =
    result ?? { chamber: 'house', hasSyncedVotes: false, votes: [], alignmentRate: null, dollarPerFavorableVote: null, favorableVotes: 0, countableVotes: 0 }

  if (votes.length === 0) {
    const msg =
      chamber === 'senate' && !hasSyncedVotes
        ? 'Senate vote data is not yet synced — only the money is shown above.'
        : 'No votes on bills related to this industry in the record yet.'
    return <p className="mt-3 text-xs text-(--sea-ink-soft)">{msg}</p>
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border border-(--line) bg-(--chip-bg) px-3 py-2 text-xs">
        {alignmentRate !== null ? (
          <>
            <span className="text-(--sea-ink-soft)">
              <span className="font-semibold text-(--sea-ink)">{favorableVotes} of {countableVotes}</span> votes favored the industry
            </span>
            <span className="font-semibold text-(--sea-ink)">{Math.round(alignmentRate * 100)}% aligned</span>
            {dollarPerFavorableVote !== null && (
              <span className="text-(--sea-ink-soft)">
                <span className="font-semibold text-(--sea-ink)">${dollarPerFavorableVote.toLocaleString()}</span> per favorable vote
              </span>
            )}
          </>
        ) : (
          <span className="text-(--sea-ink-soft)">
            Insufficient voting record to judge alignment — only{' '}
            <span className="font-semibold text-(--sea-ink)">{countableVotes}</span> vote{countableVotes === 1 ? '' : 's'} on this industry's bills so far (need 4).
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-(--line)">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-(--line) bg-(--chip-bg)">
              <th className="px-3 py-2 text-left font-medium text-(--sea-ink-soft)">Bill</th>
              <th className="px-3 py-2 text-right font-medium text-(--sea-ink-soft)">Date</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-medium text-(--sea-ink-soft)">Vote</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-medium text-(--sea-ink-soft)">Favorability</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--line)">
            {votes.map((v) => (
              <tr key={v.id}>
                <td className="px-3 py-2">
                  <a
                    href={congressBillUrl(v.bill.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-(--sea-ink) hover:underline"
                  >
                    {v.bill.title}
                  </a>
                  {v.stanceReason && (
                    <p className="mt-0.5 text-(--sea-ink-soft)">{v.stanceReason}</p>
                  )}
                  {!v.stanceReason && v.bill.summaryLlm && (
                    <p className="mt-0.5 text-(--sea-ink-soft)">{v.bill.summaryLlm}</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-(--sea-ink-soft)">
                  {new Date(v.votedAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <VoteBadge vote={v.voteCast} />
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <FavorableBadge value={v.favorable} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] text-(--sea-ink-soft)">
        Favorable = voted Yea on industry-benefiting bills or Nay on industry-harming bills, as classified by AI.
      </p>
    </div>
  )
}

// ── The merged industry row ─────────────────────────────────────────────────

type Row = {
  label: string
  slug: string | null
  amount: number
  isWatchlist: boolean
  durability: Durability
  contributors: Contributor[]
  score: ScoreRow | undefined
}

function IndustryRow({
  bioguideId,
  row,
  expanded,
  onToggle,
}: {
  bioguideId: string
  row: Row
  expanded: boolean
  onToggle: () => void
}) {
  const { label, slug, amount, isWatchlist, durability, contributors, score } = row
  const hasPacs = contributors.length > 0
  const hasVotes = slug != null

  return (
    <div className="rounded-lg border border-(--line) p-3">
      <button type="button" onClick={onToggle} className="w-full text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-medium text-(--sea-ink)">
              {isWatchlist && (
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" title="Watchlist industry" />
              )}
              {label}
              <svg
                className={`h-3.5 w-3.5 shrink-0 text-(--sea-ink-soft) transition-transform ${expanded ? 'rotate-180' : ''}`}
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </span>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-sm font-semibold text-(--sea-ink)">{fmt(amount)}</span>
              <span className="text-[11px] text-(--sea-ink-soft)">career</span>
            </div>
            <div className="mt-1.5">
              <ScoreBar value={amount} watchlist={isWatchlist} />
            </div>
            <DurabilityLine d={durability} />
          </div>
          <div className="shrink-0">
            <AlignmentHeadline s={score} />
          </div>
        </div>
      </button>

      {expanded && (
        <div className="mt-3 space-y-4">
          {hasPacs && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-(--sea-ink-soft)">
                PACs behind this money
              </p>
              <PacList contributors={contributors} />
            </div>
          )}
          {hasVotes && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-(--sea-ink-soft)">
                Votes on this industry's bills
              </p>
              {score && <MoneyContext s={score} />}
              <VoteDrillDown bioguideId={bioguideId} industry={slug} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Card ────────────────────────────────────────────────────────────────────

// Longest run of consecutive (2-year) cycles, plus the active span.
function durabilityOf(cycles: Set<number>, amount: number): Durability {
  const sorted = [...cycles].sort((a, b) => a - b)
  let longest = 0
  let cur = 0
  let prev = -99
  for (const c of sorted) {
    cur = c === prev + 2 ? cur + 1 : 1
    longest = Math.max(longest, cur)
    prev = c
  }
  return {
    activeCycles: sorted.length,
    longestStreak: longest,
    firstCycle: sorted[0] ?? 0,
    lastCycle: sorted[sorted.length - 1] ?? 0,
    perCycleAvg: sorted.length ? Math.round(amount / sorted.length) : 0,
  }
}

// Verdict-first: industries with an alignment rate on top (highest first), then
// insufficient-record ones by entrenchment (longest streak), then career total.
// Mirrors score-fn's server-side ordering, applied to the joined rows.
function verdictFirst(a: Row, b: Row): number {
  const aHas = a.score?.alignmentRate != null
  const bHas = b.score?.alignmentRate != null
  if (aHas !== bHas) return aHas ? -1 : 1
  if (aHas && bHas) return (b.score!.alignmentRate ?? 0) - (a.score!.alignmentRate ?? 0)
  if (a.durability.longestStreak !== b.durability.longestStreak)
    return b.durability.longestStreak - a.durability.longestStreak
  return b.amount - a.amount
}

export default function FollowTheMoneyCard({ bioguideId }: { bioguideId: string }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showMethodology, setShowMethodology] = useState(false)

  const { data, isPending } = useQuery({
    queryKey: ['funding', bioguideId],
    queryFn: () => getFunding({ data: { bioguideId } }),
    // Poll every 8s while a background sync is in progress and no data yet
    refetchInterval: (query) => {
      const d = query.state.data
      if (!d) return false
      return d.syncing && d.sources.length === 0 ? 8000 : false
    },
  })

  const { data: scores } = useQuery({
    queryKey: ['scores', bioguideId],
    queryFn: () => getScores({ data: { bioguideId } }),
  })

  if (isPending) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-(--line)" />
        ))}
      </div>
    )
  }

  if (!data || data.sources.length === 0) {
    if (data?.syncing) {
      return (
        <div className="space-y-3">
          <p className="text-xs text-(--sea-ink-soft)">Fetching funding data from FEC…</p>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-8 animate-pulse rounded-lg bg-(--line)" />
          ))}
        </div>
      )
    }
    return <p className="text-sm text-(--sea-ink-soft)">No funding data available.</p>
  }

  // Full career — one row per industry, totalling ALL streams across every cycle
  // (direct + bundled + independent expenditures), with a Donor Relationship
  // Durability summary. See CONTEXT.md "Donor Relationship Durability".
  const byIndustry = new Map<
    string,
    { amount: number; isWatchlist: boolean; cycles: Set<number> }
  >()
  for (const s of data.sources) {
    const e = byIndustry.get(s.industryName) ?? { amount: 0, isWatchlist: false, cycles: new Set<number>() }
    e.amount += Number(s.amount)
    e.isWatchlist = e.isWatchlist || s.isWatchlist
    if (Number(s.amount) > 0) e.cycles.add(s.electionCycle)
    byIndustry.set(s.industryName, e)
  }

  // Join the alignment score to each industry by label (1:1 by construction).
  const scoreByLabel = new Map<string, ScoreRow>()
  for (const s of scores ?? []) scoreByLabel.set(s.label, s)

  const rows: Row[] = [...byIndustry.entries()]
    .map(([label, v]) => {
      // Merge the same PAC across all career cycles so the drill-down reconciles
      // to the full-career industry total shown on the row.
      const merged = new Map<string, Contributor>()
      for (const c of data.contributors[label] ?? []) {
        const key = `${c.committeeName}|${c.contributionType}`
        const e = merged.get(key)
        if (e) e.amount = String(Number(e.amount) + Number(c.amount))
        else merged.set(key, { ...c })
      }
      const contributors = [...merged.values()].sort((a, b) => Number(b.amount) - Number(a.amount))
      const score = scoreByLabel.get(label)
      return {
        label,
        slug: score?.industry ?? null,
        amount: v.amount,
        isWatchlist: v.isWatchlist,
        durability: durabilityOf(v.cycles, v.amount),
        contributors,
        score,
      }
    })
    .sort(verdictFirst)
    .slice(0, 12)

  // Overall career span across all industries, for the header.
  const allCycles = [...byIndustry.values()].flatMap((v) => [...v.cycles])
  const spanFrom = allCycles.length ? Math.min(...allCycles) : data.currentCycle
  const spanTo = allCycles.length ? Math.max(...allCycles) : data.currentCycle

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <button
          onClick={() => setShowMethodology((v) => !v)}
          className="text-xs text-(--lagoon-deep) hover:underline"
        >
          How is this calculated?
        </button>
        <p className="text-xs text-(--sea-ink-soft)">
          Career: {spanFrom}–{spanTo} · Data:{' '}
          <a href="https://fec.gov" target="_blank" rel="noopener noreferrer" className="underline hover:text-(--sea-ink)">
            FEC.gov
          </a>
        </p>
      </div>

      {showMethodology && (
        <div className="rounded-lg border border-(--line) bg-(--chip-bg) p-3 text-xs leading-relaxed text-(--sea-ink-soft) whitespace-pre-line">
          {METHODOLOGY}
        </div>
      )}

      <div className="space-y-3">
        {rows.map((r) => (
          <IndustryRow
            key={r.label}
            bioguideId={bioguideId}
            row={r}
            expanded={expanded === r.label}
            onToggle={() => setExpanded(expanded === r.label ? null : r.label)}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-(--sea-ink-soft)">
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
          Watchlist industry
        </span>
        <span>Click a row for the PACs behind it and how the votes aligned</span>
      </div>

      <p className="text-[11px] leading-relaxed text-(--sea-ink-soft)">
        Totals are full-career organized PAC money. The per-row line shows the{' '}
        <span className="font-medium text-amber-700 dark:text-amber-400">durability</span> of the
        relationship — how many cycles the industry has funded this member and its longest
        unbroken streak. A long, unbroken streak (marked <em>entrenched</em>) signals a
        persistent donor relationship, which a single large but recent total does not.
      </p>

      <p className="text-[11px] leading-relaxed text-(--sea-ink-soft)">
        Pro-Israel totals include bundled individual donations routed through PAC conduits
        (e.g. AIPAC); other industries reflect direct PAC contributions only, so a large
        pro-Israel figure partly reflects that broader, bundled stream.
      </p>

      <div className="rounded-lg border border-(--line) bg-(--chip-bg) p-2.5 text-[11px] leading-relaxed text-(--sea-ink-soft)">
        <span className="font-medium text-(--sea-ink)">Comparing to TrackAIPAC:</span>{' '}
        our pro-Israel figure counts FEC-traceable PAC money — both direct contributions and
        individual donations bundled through conduit PACs (AIPAC, J Street, JACPAC), taken from
        each PAC's own filings. These reproduce the per-PAC totals published by{' '}
        <a
          href="https://www.trackaipac.com/congress"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-(--sea-ink)"
        >
          TrackAIPAC ↗
        </a>. Their broader headline figure may run higher where it also attributes
        individually-given donations by donor affiliation, which committee filings don't support.
      </div>
    </div>
  )
}
