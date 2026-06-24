import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getVotes } from './voting-fn'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'
import { congressBillUrl } from '#/lib/congress-bill-url'

const TOPIC_FILTERS = [
  { label: 'All', value: null },
  { label: 'Healthcare', value: 'Health' },
  { label: 'Defense', value: 'Armed Forces and National Security' },
  { label: 'Energy', value: 'Energy' },
  { label: 'Finance', value: 'Finance and Financial Sector' },
  { label: 'Technology', value: 'Science, Technology, Communications' },
]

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

export default function VotingLayer({ bioguideId }: { bioguideId: string }) {
  const [filter, setFilter] = useState<string | null>(null)

  const { data: votes, isPending } = useQuery({
    queryKey: ['votes', bioguideId],
    queryFn: () => getVotes({ data: { bioguideId } }),
  })

  const filtered = filter
    ? (votes ?? []).filter((v) => v.bill.policyArea === filter)
    : (votes ?? [])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TOPIC_FILTERS.map((f) => (
          <button
            key={f.label}
            onClick={() => setFilter(f.value)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filter === f.value
                ? 'bg-[var(--lagoon-deep)] text-white'
                : 'border border-[var(--line)] text-(--sea-ink-soft) hover:border-[var(--lagoon-deep)] hover:text-(--sea-ink)'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-[var(--line)]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-(--sea-ink-soft)">No votes found for this filter.</p>
      ) : (
        <div className="divide-y divide-[var(--line)]">
          {filtered.map((v) => (
            <div key={v.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <a
                    href={congressBillUrl(v.bill.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-(--sea-ink) hover:underline line-clamp-1"
                  >
                    {v.bill.title}
                  </a>
                  {v.bill.watchlistIndustry && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      {WATCHLIST_INDUSTRY_LABELS[v.bill.watchlistIndustry as keyof typeof WATCHLIST_INDUSTRY_LABELS] ?? v.bill.watchlistIndustry}
                    </span>
                  )}
                </div>
                {v.bill.summaryLlm && (
                  <p className="text-xs text-(--sea-ink-soft) line-clamp-2">{v.bill.summaryLlm}</p>
                )}
                <p className="mt-1 text-xs text-(--sea-ink-soft)">
                  {new Date(v.votedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  {v.bill.policyArea && ` · ${v.bill.policyArea}`}
                </p>
              </div>
              <div className="shrink-0">
                <VoteBadge vote={v.voteCast} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
