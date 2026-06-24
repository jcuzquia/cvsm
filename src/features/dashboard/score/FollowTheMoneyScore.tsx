import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getScores } from './score-fn'
import { getVotesByIndustry } from '../voting/voting-fn'
import { congressBillUrl } from '#/lib/congress-bill-url'

const METHODOLOGY = `Follow the Money asks one question per industry: is industry money plausibly swaying this representative's votes?

It juxtaposes two things:
1. Alignment rate — of the votes that actually take a side on this industry's bills, what share favored the industry? Each bill is classified by AI as benefiting ("pro") or harming ("anti") the industry; a vote is Favorable if the rep voted Yea on a pro bill or Nay on an anti bill.
2. Network money deployed — the total the industry put around this seat: direct PAC contributions, bundled/conduit donations, and supportive outside spending (independent expenditures). This figure is recency-weighted, to stay commensurate with the current voting record.

3. Donor relationship durability — how persistently the industry has funded this representative across their whole FEC career: the career total, how many cycles it gave money, and its longest unbroken streak of consecutive cycles. A streak of 4+ consecutive cycles (8+ years) is marked "entrenched." A persistent, decades-long relationship is a stronger signal that votes track donor opinion than a single large but recent contribution — and unlike a raw dollar total, a streak can't be inflated by tenure alone (a freshman can't have one).

We only show an alignment rate once there are at least 5 votes that take a side. Below that the record is too thin to judge, so the row reads "insufficient voting record" and shows the money only — money alone is never treated as a voting verdict.

The "$ per favorable vote" figure is the deployed money divided by the favorable votes: what the industry's money works out to per vote it got.

Comparing this rep against peers who did NOT take the money ("abnormal vs. baseline") is coming once enough of the chamber's voting record is gathered. Today's rate is this representative's own pattern.`

function VoteBadge({ vote }: { vote: string }) {
  const color =
    vote === 'Yea'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
      : vote === 'Nay'
        ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
        : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'

  return (
    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${color}`}>
      {vote}
    </span>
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
            <span className="font-semibold text-(--sea-ink)">{countableVotes}</span> vote{countableVotes === 1 ? '' : 's'} on this industry's bills so far (need 5).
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

function fmtMoney(n: number) {
  if (n >= 1_000_000) return '$' + (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (n >= 1_000) return '$' + Math.round(n / 1_000) + 'K'
  return '$' + Math.round(n).toLocaleString()
}

type ScoreRow = Awaited<ReturnType<typeof getScores>>[number]

// Headline verdict for an industry row: an alignment rate when the record is
// deep enough, otherwise "insufficient record". Never a funding-magnitude score.
function AlignmentHeadline({ s }: { s: ScoreRow }) {
  if (s.alignmentRate == null) {
    return (
      <span className="rounded-md bg-(--chip-bg) px-2 py-1 text-xs font-medium text-(--sea-ink-soft)">
        Insufficient record
      </span>
    )
  }
  const pct = Math.round(s.alignmentRate * 100)
  // High favorable rate alongside industry money is the pattern worth flagging.
  const tone =
    pct >= 70
      ? 'text-red-500'
      : pct >= 40
        ? 'text-amber-500'
        : 'text-emerald-500'
  return (
    <div className="text-right">
      <div className={`text-2xl font-bold tabular-nums ${tone}`}>
        {pct}%
        <span className="ml-1 text-xs font-normal text-(--sea-ink-soft)">aligned</span>
      </div>
      <div className="text-[11px] text-(--sea-ink-soft)">
        {s.favorableVotes} of {s.countableVotes} favorable
      </div>
    </div>
  )
}

// Itemized money context — the three deployed streams, only those present.
function MoneyContext({ s }: { s: ScoreRow }) {
  const parts: string[] = []
  if (s.moneyDirect > 0) parts.push(`${fmtMoney(s.moneyDirect)} direct`)
  if (s.moneyBundled > 0) parts.push(`${fmtMoney(s.moneyBundled)} bundled`)
  if (s.moneyIE > 0) parts.push(`${fmtMoney(s.moneyIE)} outside spending`)
  return (
    <div className="text-xs text-(--sea-ink-soft)">
      <span className="font-medium text-(--sea-ink)">{fmtMoney(s.networkMoneyDeployed)}</span> deployed (recent)
      {parts.length > 0 && <span> · {parts.join(' · ')}</span>}
    </div>
  )
}

// Donor Relationship Durability — full-career, money-only. A long unbroken
// streak (4+ consecutive cycles) signals an entrenched relationship.
function DurabilityContext({ s }: { s: ScoreRow }) {
  if (s.careerTotal <= 0 || s.activeCycles === 0) return null
  const entrenched = s.longestStreak >= 4
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-(--sea-ink-soft)">
      <span className="font-medium text-(--sea-ink)">{fmtMoney(s.careerTotal)}</span>
      <span>career</span>
      <span>·</span>
      <span>
        {s.activeCycles} {s.activeCycles === 1 ? 'cycle' : 'cycles'}
        {s.firstCycle && s.lastCycle ? ` (${s.firstCycle}–${s.lastCycle})` : ''}
      </span>
      <span>·</span>
      {entrenched ? (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          entrenched · {s.longestStreak}-cycle streak
        </span>
      ) : (
        <span>{s.longestStreak}-cycle streak</span>
      )}
    </div>
  )
}

export default function FollowTheMoneyScore({ bioguideId }: { bioguideId: string }) {
  const [showMethodology, setShowMethodology] = useState(false)
  const [expandedIndustry, setExpandedIndustry] = useState<string | null>(null)

  const { data: scores, isPending } = useQuery({
    queryKey: ['scores', bioguideId],
    queryFn: () => getScores({ data: { bioguideId } }),
  })

  if (isPending) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-(--line)" />
        ))}
      </div>
    )
  }

  if (!scores || scores.length === 0) {
    return <p className="text-sm text-(--sea-ink-soft)">Score not yet computed.</p>
  }

  return (
    <div className="space-y-4">
      <button
        onClick={() => setShowMethodology((v) => !v)}
        className="text-xs text-(--lagoon-deep) hover:underline"
      >
        How is this calculated?
      </button>

      {showMethodology && (
        <div className="rounded-lg border border-(--line) bg-(--chip-bg) p-3 text-xs leading-relaxed text-(--sea-ink-soft) whitespace-pre-line">
          {METHODOLOGY}
        </div>
      )}

      <div className="space-y-3">
        {scores.map((s) => {
          const isExpanded = expandedIndustry === s.industry
          return (
            <div key={s.id} className="rounded-lg border border-(--line) p-3">
              <button
                className="w-full text-left"
                onClick={() => setExpandedIndustry(isExpanded ? null : s.industry)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-(--sea-ink)">
                      {s.label}
                      <svg
                        className={`h-3.5 w-3.5 shrink-0 text-(--sea-ink-soft) transition-transform ${isExpanded ? 'rotate-180' : ''}`}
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
                    <div className="mt-1">
                      <MoneyContext s={s} />
                      <DurabilityContext s={s} />
                    </div>
                  </div>
                  <AlignmentHeadline s={s} />
                </div>
              </button>

              {isExpanded && (
                <VoteDrillDown bioguideId={bioguideId} industry={s.industry} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
