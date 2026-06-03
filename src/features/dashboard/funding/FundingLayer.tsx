import { useQuery } from '@tanstack/react-query'
import { getFunding } from './funding-fn'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'

function fmt(amount: string) {
  return '$' + Number(amount).toLocaleString()
}

function ScoreBar({ value, watchlist }: { value: number; watchlist: boolean }) {
  const width = Math.min(100, (value / 600000) * 100)
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--line)]">
      <div
        className={`h-full rounded-full transition-all ${watchlist ? 'bg-amber-500' : 'bg-[var(--lagoon-deep)]'}`}
        style={{ width: `${width}%` }}
      />
    </div>
  )
}

export default function FundingLayer({ bioguideId }: { bioguideId: string }) {
  const { data, isPending } = useQuery({
    queryKey: ['funding', bioguideId],
    queryFn: () => getFunding({ data: { bioguideId } }),
  })

  if (isPending) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-[var(--line)]" />
        ))}
      </div>
    )
  }

  if (!data || data.sources.length === 0) {
    return <p className="text-sm text-(--sea-ink-soft)">No funding data available.</p>
  }

  const currentSources = data.sources
    .filter((s) => s.electionCycle === data.currentCycle)
    .slice(0, 10)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-(--sea-ink-soft)">
          {data.currentCycle} election cycle
        </p>
        <p className="text-xs text-(--sea-ink-soft)">
          Data: <a href="https://opensecrets.org" target="_blank" rel="noopener noreferrer" className="underline hover:text-(--sea-ink)">OpenSecrets.org</a>
        </p>
      </div>

      <div className="space-y-3">
        {currentSources.map((s) => (
          <div key={s.id}>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-(--sea-ink)">
                {s.isWatchlist && (
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" title="Watchlist industry" />
                )}
                {s.industryName}
              </span>
              <span className="shrink-0 text-sm font-semibold text-(--sea-ink)">
                {fmt(s.amount)}
              </span>
            </div>
            <ScoreBar value={Number(s.amount)} watchlist={s.isWatchlist} />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 pt-1 text-xs text-(--sea-ink-soft)">
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
          Watchlist industry
        </span>
      </div>
    </div>
  )
}
