import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getScores } from './score-fn'

const METHODOLOGY = `The Follow the Money score (0–100) measures alignment between a representative's donor industries and their voting behavior.

For each watchlist industry:
1. Identify all votes on bills whose Congress.gov policy area maps to that industry.
2. For each such vote, check whether the representative voted in a way that favors their donors in that industry (e.g. voted against drug pricing legislation while receiving pharma donations).
3. Weight each vote by recency: current election cycle = 1.0×, previous cycle = 0.5×, older = excluded.
4. Divide weighted aligned votes by total weighted industry-relevant votes to produce a 0–100 score.

A score of 100 means the representative always voted to benefit their donors in that industry. A score of 0 means they consistently voted against their donors' interests. The score reflects patterns in public records — it draws no conclusions about intent.`

function ScoreRing({ score }: { score: number }) {
  const color =
    score >= 70
      ? 'text-red-500'
      : score >= 40
        ? 'text-amber-500'
        : 'text-emerald-500'

  return (
    <div className={`text-3xl font-bold tabular-nums ${color}`}>
      {score}
      <span className="text-sm font-normal text-(--sea-ink-soft)">/100</span>
    </div>
  )
}

export default function FollowTheMoneyScore({ bioguideId }: { bioguideId: string }) {
  const [showMethodology, setShowMethodology] = useState(false)

  const { data: scores, isPending } = useQuery({
    queryKey: ['scores', bioguideId],
    queryFn: () => getScores({ data: { bioguideId } }),
  })

  if (isPending) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-[var(--line)]" />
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
        <div className="rounded-lg border border-[var(--line)] bg-[var(--chip-bg)] p-3 text-xs leading-relaxed text-(--sea-ink-soft) whitespace-pre-line">
          {METHODOLOGY}
        </div>
      )}

      <div className="space-y-3">
        {scores.map((s) => {
          const barColor =
            s.score >= 70
              ? 'bg-red-400'
              : s.score >= 40
                ? 'bg-amber-400'
                : 'bg-emerald-400'
          return (
            <div key={s.id}>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm text-(--sea-ink)">{s.label}</span>
                <ScoreRing score={s.score} />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                <div
                  className={`h-full rounded-full ${barColor}`}
                  style={{ width: `${s.score}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
