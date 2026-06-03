import { useQuery } from '@tanstack/react-query'
import { getTrades } from './trades-fn'
import { WATCHLIST_INDUSTRY_LABELS } from '#/lib/watchlist-industries'

export default function TradesLayer({ bioguideId }: { bioguideId: string }) {
  const { data: trades, isPending } = useQuery({
    queryKey: ['trades', bioguideId],
    queryFn: () => getTrades({ data: { bioguideId } }),
  })

  if (isPending) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-14 animate-pulse rounded-lg bg-[var(--line)]" />
        ))}
      </div>
    )
  }

  if (!trades || trades.length === 0) {
    return <p className="text-sm text-(--sea-ink-soft)">No STOCK Act disclosures found.</p>
  }

  const flaggedCount = trades.filter((t) => t.isFlagged).length

  return (
    <div className="space-y-4">
      {flaggedCount > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          {flaggedCount} trade{flaggedCount !== 1 ? 's' : ''} flagged — ticker industry overlaps with top donor industry
        </div>
      )}

      <div className="divide-y divide-[var(--line)]">
        {trades.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-3">
              <span
                className={`rounded px-2 py-0.5 text-xs font-bold ${
                  t.direction === 'BUY'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                }`}
              >
                {t.direction}
              </span>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-(--sea-ink)">{t.ticker}</span>
                  {t.isFlagged && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-300" title="Industry overlaps with top donor">
                      ⚑ flagged
                    </span>
                  )}
                </div>
                <p className="text-xs text-(--sea-ink-soft)">
                  {t.watchlistIndustry
                    ? WATCHLIST_INDUSTRY_LABELS[t.watchlistIndustry as keyof typeof WATCHLIST_INDUSTRY_LABELS]
                    : t.gicsSector}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium text-(--sea-ink)">{t.amountRange}</p>
              <div className="flex items-center justify-end gap-2">
                <p className="text-xs text-(--sea-ink-soft)">
                  {new Date(t.tradeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
                {t.disclosureUrl && (
                  <a
                    href={t.disclosureUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-(--lagoon-deep) hover:underline"
                  >
                    Filing ↗
                  </a>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
