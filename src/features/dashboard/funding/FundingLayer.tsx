import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getFunding } from './funding-fn'

function fmt(amount: string | number) {
  return '$' + Number(amount).toLocaleString()
}

function fmtCompact(amount: number) {
  if (amount >= 1_000_000) return '$' + (amount / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (amount >= 1_000) return '$' + Math.round(amount / 1_000) + 'K'
  return '$' + amount
}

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

function SourceRow({
  name,
  amount,
  isWatchlist,
  durability,
  contributors,
  expanded,
  onToggle,
}: {
  name: string
  amount: number
  isWatchlist: boolean
  durability: Durability
  contributors: Contributor[]
  expanded: boolean
  onToggle: () => void
}) {
  const hasDetail = contributors.length > 0
  const hasBundled = contributors.some((c) => c.contributionType === 'bundled')

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        disabled={!hasDetail}
        className={`w-full text-left ${hasDetail ? '' : 'cursor-default'}`}
      >
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-medium text-(--sea-ink)">
            {isWatchlist && (
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" title="Watchlist industry" />
            )}
            {name}
            {hasDetail && (
              <svg
                className={`h-3.5 w-3.5 text-(--sea-ink-soft) transition-transform ${expanded ? 'rotate-180' : ''}`}
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
              </svg>
            )}
          </span>
          <span className="shrink-0 text-sm font-semibold text-(--sea-ink)">{fmt(amount)}</span>
        </div>
        <ScoreBar value={amount} watchlist={isWatchlist} />
        <DurabilityLine d={durability} />
      </button>

      {expanded && hasDetail && (
        <div className="mt-2 space-y-1.5 rounded-lg border border-(--line) bg-(--chip-bg) p-2.5">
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
      )}
    </div>
  )
}

export default function FundingLayer({ bioguideId }: { bioguideId: string }) {
  const [expanded, setExpanded] = useState<string | null>(null)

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

  // Full career — one row per industry, totalling ALL streams across every cycle
  // (direct + bundled + independent expenditures), with a Donor Relationship
  // Durability summary. A durable multi-cycle relationship, not a single big
  // cycle, is the capture signal. See CONTEXT.md "Donor Relationship Durability".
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

  // Longest run of consecutive (2-year) cycles, plus the active span.
  function durabilityOf(cycles: Set<number>): Durability {
    const sorted = [...cycles].sort((a, b) => a - b)
    let longest = 0, cur = 0, prev = -99
    for (const c of sorted) {
      cur = c === prev + 2 ? cur + 1 : 1
      longest = Math.max(longest, cur)
      prev = c
    }
    const amount = 0 // filled by caller
    return {
      activeCycles: sorted.length,
      longestStreak: longest,
      firstCycle: sorted[0] ?? 0,
      lastCycle: sorted[sorted.length - 1] ?? 0,
      perCycleAvg: amount,
    }
  }

  const rows = [...byIndustry.entries()]
    .map(([name, v]) => {
      const d = durabilityOf(v.cycles)
      d.perCycleAvg = d.activeCycles ? Math.round(v.amount / d.activeCycles) : 0
      return { name, amount: v.amount, isWatchlist: v.isWatchlist, durability: d }
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 12)

  // Overall career span across all industries, for the header.
  const allCycles = [...byIndustry.values()].flatMap((v) => [...v.cycles])
  const spanFrom = allCycles.length ? Math.min(...allCycles) : data.currentCycle
  const spanTo = allCycles.length ? Math.max(...allCycles) : data.currentCycle

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-(--sea-ink-soft)">Career: {spanFrom}–{spanTo}</p>
        <p className="text-xs text-(--sea-ink-soft)">
          Data: <a href="https://fec.gov" target="_blank" rel="noopener noreferrer" className="underline hover:text-(--sea-ink)">FEC.gov</a>
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((r) => {
          // Merge the same PAC across all career cycles so the drill-down
          // reconciles to the full-career industry total shown on the row.
          const merged = new Map<string, Contributor>()
          for (const c of data.contributors[r.name] ?? []) {
            const key = `${c.committeeName}|${c.contributionType}`
            const e = merged.get(key)
            if (e) e.amount = String(Number(e.amount) + Number(c.amount))
            else merged.set(key, { ...c })
          }
          const contributors = [...merged.values()].sort(
            (a, b) => Number(b.amount) - Number(a.amount),
          )
          return (
            <SourceRow
              key={r.name}
              name={r.name}
              amount={r.amount}
              isWatchlist={r.isWatchlist}
              durability={r.durability}
              contributors={contributors}
              expanded={expanded === r.name}
              onToggle={() => setExpanded(expanded === r.name ? null : r.name)}
            />
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-(--sea-ink-soft)">
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
          Watchlist industry
        </span>
        <span>Click a row to see the PACs behind it</span>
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
