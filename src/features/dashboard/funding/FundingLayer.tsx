import { useQuery } from '@tanstack/react-query'
import { getFunding } from './funding-fn'

function fmt(amount: string) {
  return '$' + Number(amount).toLocaleString()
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

function SourceRow({
  name,
  amount,
  isWatchlist,
  badge,
}: {
  name: string
  amount: string
  isWatchlist: boolean
  badge?: string
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium text-(--sea-ink)">
          {isWatchlist && (
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" title="Watchlist industry" />
          )}
          {name}
          {badge && (
            <span className="rounded-full bg-(--line) px-1.5 py-0.5 text-[10px] font-normal text-(--sea-ink-soft)">
              {badge}
            </span>
          )}
        </span>
        <span className="shrink-0 text-sm font-semibold text-(--sea-ink)">
          {fmt(amount)}
        </span>
      </div>
      <ScoreBar value={Number(amount)} watchlist={isWatchlist} />
    </div>
  )
}

export default function FundingLayer({ bioguideId }: { bioguideId: string }) {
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

  const current = data.sources.filter((s) => s.electionCycle === data.currentCycle)

  // Direct PAC checks and bundled/conduit earmarks (e.g. AIPAC) are both money
  // the campaign received — combine them per industry into one contributions
  // figure. (Independent expenditures are outside spending, shown separately.)
  const contribByIndustry = new Map<string, { amount: number; isWatchlist: boolean }>()
  for (const s of current) {
    if (s.contributionType === 'independent_expenditure') continue
    const e = contribByIndustry.get(s.industryName) ?? { amount: 0, isWatchlist: false }
    e.amount += Number(s.amount)
    e.isWatchlist = e.isWatchlist || s.isWatchlist
    contribByIndustry.set(s.industryName, e)
  }
  const directSources = [...contribByIndustry.entries()]
    .map(([industryName, v]) => ({
      id: industryName,
      industryName,
      amount: String(v.amount),
      isWatchlist: v.isWatchlist,
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .slice(0, 10)

  const ieSources = current.filter((s) => s.contributionType === 'independent_expenditure')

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
        {directSources.map((s) => (
          <SourceRow
            key={s.id}
            name={s.industryName}
            amount={s.amount}
            isWatchlist={s.isWatchlist}
          />
        ))}
      </div>

      {ieSources.length > 0 && (
        <div className="space-y-3 border-t border-(--line) pt-4">
          <p className="text-xs font-medium text-(--sea-ink-soft)">
            Outside spending (independent expenditures)
          </p>
          <p className="text-[11px] text-(--sea-ink-soft)">
            Money spent <em>on this candidate's behalf</em> by outside groups — not donations to the campaign.
          </p>
          {ieSources.map((s) => (
            <SourceRow
              key={s.id}
              name={s.industryName}
              amount={s.amount}
              isWatchlist={s.isWatchlist}
              badge="outside spending"
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 pt-1 text-xs text-(--sea-ink-soft)">
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
          Watchlist industry
        </span>
      </div>
    </div>
  )
}
