import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { getTradesTimeline } from './timeline-fn'
import type { BillSpan, TimelinePoint, WeeklyCandle } from './timeline-fn'

type Lens = 'candles' | 'cumulative'
/** Which bill events to pin on the rail above the chart. */
type EventMode = 'near' | 'all' | 'hidden'

/** Bill events within this window of any mapped trade are "near". */
const NEAR_TRADE_MS = 45 * 24 * 60 * 60 * 1000
const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000
/** Matches the YAxis `width` so the event rail aligns with the plot. */
const Y_AXIS_WIDTH = 52
const CHART_RIGHT_MARGIN = 12
const CHART_TOP = 12
const CHART_BOTTOM = 28
const CHART_HEIGHT = 280
/** Collapse bills whose vote dates land within this many plot-pixels. */
const CLUSTER_PX = 20
const RAIL_HEIGHT = 36

const MARKER_COLOR: Record<BillSpan['favorable'], string> = {
  yes: '#d97706',
  no: '#2563eb',
  neutral: 'var(--sea-ink-soft)',
}
const MARKER_LABEL: Record<BillSpan['favorable'], string> = {
  yes: 'favorable to industry',
  no: 'adverse to industry',
  neutral: 'neutral / not voting',
}

const BUY_FILL = 'var(--lagoon-deep)'
const SELL_FILL = '#94a3b8'
const WICK_STROKE = 'var(--sea-ink-soft)'

function formatDollars(n: number): string {
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(n)
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`
  return `${sign}$${abs}`
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatWeekLabel(ms: number): string {
  return `Week of ${formatDate(ms)}`
}

function currentCycleStart(): number {
  const y = new Date().getFullYear()
  const endYear = y % 2 === 0 ? y : y + 1
  return Date.UTC(endYear - 1, 0, 1)
}

function spanStart(b: BillSpan): number {
  if (b.introducedAt == null) return b.votedAt
  return Math.min(b.introducedAt, b.votedAt)
}

function spanEnd(b: BillSpan): number {
  if (b.introducedAt == null) return b.votedAt
  return Math.max(b.introducedAt, b.votedAt)
}

function billNearTrade(b: BillSpan, tradeDates: number[]): boolean {
  const start = spanStart(b)
  const end = spanEnd(b)
  return tradeDates.some((t) => t >= start - NEAR_TRADE_MS && t <= end + NEAR_TRADE_MS)
}

interface BillCluster {
  bills: BillSpan[]
  /** Anchor x in plot pixels (vote-date centroid). */
  anchorX: number
}

/** Greedy cluster by vote-date pixel proximity — dense floor days become one chip. */
function clusterBills(
  bills: BillSpan[],
  xMin: number,
  xMax: number,
  plotW: number,
): BillCluster[] {
  const span = Math.max(1, xMax - xMin)
  const sorted = [...bills].sort((a, b) => a.votedAt - b.votedAt)
  const clusters: BillCluster[] = []
  for (const b of sorted) {
    const x = ((b.votedAt - xMin) / span) * plotW
    const last = clusters.at(-1)
    if (last && Math.abs(x - last.anchorX) <= CLUSTER_PX) {
      last.bills.push(b)
      last.anchorX =
        last.bills.reduce((s, bill) => s + ((bill.votedAt - xMin) / span) * plotW, 0) /
        last.bills.length
    } else {
      clusters.push({ bills: [b], anchorX: x })
    }
  }
  return clusters
}

function LineTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: TimelinePoint }> }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg border border-(--line) bg-(--surface-strong) px-3 py-2 text-xs shadow-md backdrop-blur">
      <p className="font-semibold text-(--sea-ink)">
        {p.direction} {p.ticker} · {p.amountRange}
      </p>
      <p className="text-(--sea-ink-soft)">{formatDate(p.date)}</p>
      <p className="mt-1 text-(--sea-ink)">
        Net disclosed: <span className="font-medium">{formatDollars(p.netMid)}</span>
      </p>
      <p className="text-(--sea-ink-soft)">
        Range {formatDollars(p.netLower)} … {formatDollars(p.netUpper)}
      </p>
    </div>
  )
}

function CandleTooltip({ candle }: { candle: WeeklyCandle }) {
  const buyPct = candle.totalMid > 0 ? Math.round((candle.buyMid / candle.totalMid) * 100) : 0
  const sellPct = 100 - buyPct
  const delta = candle.close - candle.open
  return (
    <div className="rounded-lg border border-(--line) bg-(--surface-strong) px-3 py-2 text-xs shadow-md backdrop-blur">
      <p className="font-semibold text-(--sea-ink)">{formatWeekLabel(candle.weekStart)}</p>
      <p className="mt-1 text-(--sea-ink)">
        Cumulative {formatDollars(candle.open)} → {formatDollars(candle.close)}
        <span className="text-(--sea-ink-soft)">
          {' '}
          ({delta >= 0 ? '+' : ''}
          {formatDollars(delta)})
        </span>
      </p>
      <p className="text-(--sea-ink-soft)">
        Wick {formatDollars(candle.low)} … {formatDollars(candle.high)}
      </p>
      <p className="mt-1 text-(--sea-ink)">
        Week share: <span style={{ color: BUY_FILL }}>BUY {buyPct}%</span>
        {' · '}
        <span style={{ color: SELL_FILL }}>SELL {sellPct}%</span>
      </p>
      <p className="text-(--sea-ink-soft)">
        {candle.tradeCount} trade{candle.tradeCount === 1 ? '' : 's'} · activity{' '}
        {formatDollars(candle.totalMid)}
      </p>
    </div>
  )
}

function BillPopover({ bills }: { bills: BillSpan[] }) {
  return (
    <div className="max-h-56 w-72 overflow-y-auto rounded-lg border border-(--line) bg-(--surface-strong) px-2.5 py-2 text-xs shadow-md backdrop-blur">
      <p className="mb-1.5 font-semibold text-(--sea-ink)">
        {bills.length} bill{bills.length === 1 ? '' : 's'}
      </p>
      <ul className="space-y-2">
        {bills.map((b) => (
          <li key={b.billId} className="border-t border-(--line) pt-1.5 first:border-t-0 first:pt-0">
            <p className="font-medium leading-snug text-(--sea-ink)">{b.billTitle}</p>
            <p className="mt-0.5 text-(--sea-ink-soft)">
              {b.introducedAt != null ? (
                <>
                  Intro {formatDate(b.introducedAt)} → vote {formatDate(b.votedAt)}
                </>
              ) : (
                <>Voted {formatDate(b.votedAt)}</>
              )}
            </p>
            <p className="text-(--sea-ink-soft)">
              <span style={{ color: MARKER_COLOR[b.favorable] }}>{b.voteCast}</span>
              {' · '}
              {MARKER_LABEL[b.favorable]}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Bill event rail: each bill is an intro→vote mini-candle. Votes that land on
 * top of each other collapse into a count chip; hover lists the bills.
 */
function BillEventRail({
  bills,
  xMin,
  xMax,
}: {
  bills: BillSpan[]
  xMin: number
  xMax: number
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [plotW, setPlotW] = useState(0)
  const [openKey, setOpenKey] = useState<string | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setPlotW(Math.max(0, el.clientWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const clusters = useMemo(
    () => (plotW > 0 ? clusterBills(bills, xMin, xMax, plotW) : []),
    [bills, xMin, xMax, plotW],
  )

  const timeSpan = Math.max(1, xMax - xMin)

  if (bills.length === 0) {
    return (
      <div
        className="mb-1 flex items-center text-[10px] text-(--sea-ink-soft)"
        style={{ height: RAIL_HEIGHT, paddingLeft: Y_AXIS_WIDTH, paddingRight: CHART_RIGHT_MARGIN }}
      >
        No bill events in this filter
      </div>
    )
  }

  return (
    <div
      className="relative mb-1"
      style={{ paddingLeft: Y_AXIS_WIDTH, paddingRight: CHART_RIGHT_MARGIN }}
      aria-label="Bill events"
    >
      <div
        ref={wrapRef}
        className="relative w-full border-b border-(--line)"
        style={{ height: RAIL_HEIGHT }}
      >
        {clusters.map((cluster, idx) => {
          const key = `${cluster.bills[0].billId}-${idx}`
          const isOpen = openKey === key

          if (cluster.bills.length === 1) {
            const b = cluster.bills[0]
            const start = spanStart(b)
            const end = spanEnd(b)
            const leftPct = ((start - xMin) / timeSpan) * 100
            const widthPct = Math.max(0.4, ((end - start) / timeSpan) * 100)
            const color = MARKER_COLOR[b.favorable]
            const hasIntro = b.introducedAt != null && b.introducedAt !== b.votedAt

            return (
              <div
                key={key}
                className="absolute top-1/2 -translate-y-1/2"
                style={{ left: `${leftPct}%`, width: `${widthPct}%`, minWidth: 8 }}
                onMouseEnter={() => setOpenKey(key)}
                onMouseLeave={() => setOpenKey(null)}
              >
                <button
                  type="button"
                  className="relative flex h-3 w-full items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-(--lagoon-deep)"
                  aria-label={`${b.billTitle}: ${hasIntro ? 'introduced to vote' : 'voted'}`}
                >
                  {/* Intro→vote body */}
                  <span
                    className="absolute inset-y-1 left-0 right-0 rounded-sm"
                    style={{ background: color, opacity: 0.55 }}
                  />
                  {/* Open (intro) tick */}
                  {hasIntro && (
                    <span
                      className="absolute top-0 bottom-0 left-0 w-0.5 rounded-full"
                      style={{ background: color }}
                    />
                  )}
                  {/* Close (vote) tick */}
                  <span
                    className="absolute top-0 bottom-0 right-0 w-0.5 rounded-full"
                    style={{ background: color }}
                  />
                </button>
                {isOpen && (
                  <div className="absolute top-full left-0 z-20 mt-1">
                    <BillPopover bills={[b]} />
                  </div>
                )}
              </div>
            )
          }

          // Cluster chip — dense vote days
          const counts = { yes: 0, no: 0, neutral: 0 }
          for (const b of cluster.bills) counts[b.favorable]++
          const favorKeys: Array<BillSpan['favorable']> = ['yes', 'no', 'neutral']
          const dominant = favorKeys.reduce((best, k) => (counts[k] > counts[best] ? k : best), favorKeys[0])
          const leftPct = (cluster.anchorX / Math.max(1, plotW)) * 100

          return (
            <div
              key={key}
              className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${leftPct}%` }}
              onMouseEnter={() => setOpenKey(key)}
              onMouseLeave={() => setOpenKey(null)}
            >
              <button
                type="button"
                className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold text-white shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-(--lagoon-deep)"
                style={{ background: MARKER_COLOR[dominant] }}
                aria-label={`${cluster.bills.length} bills near this date`}
              >
                {cluster.bills.length}
              </button>
              {isOpen && (
                <div className="absolute top-full left-1/2 z-20 mt-1 -translate-x-1/2">
                  <BillPopover bills={cluster.bills} />
                </div>
              )}
            </div>
          )
        })}
      </div>
      <p className="mt-0.5 text-[10px] text-(--sea-ink-soft)" style={{ paddingLeft: 0 }}>
        Bars: intro → vote · numbered chips: clustered votes (hover for list)
      </p>
    </div>
  )
}

function CandlestickChart({
  candles,
  xMin,
  xMax,
}: {
  candles: WeeklyCandle[]
  xMin: number
  xMax: number
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hovered, setHovered] = useState<WeeklyCandle | null>(null)
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const plotLeft = Y_AXIS_WIDTH
  const plotRight = width - CHART_RIGHT_MARGIN
  const plotTop = CHART_TOP
  const plotBottom = CHART_HEIGHT - CHART_BOTTOM
  const plotW = Math.max(1, plotRight - plotLeft)
  const plotH = Math.max(1, plotBottom - plotTop)

  const { yMin, yMax, yTicks, xTicks } = useMemo(() => {
    const lows = candles.map((c) => c.low)
    const highs = candles.map((c) => c.high)
    let min = Math.min(0, ...lows)
    let max = Math.max(0, ...highs)
    if (min === max) {
      min -= 1
      max += 1
    }
    const pad = (max - min) * 0.08
    min -= pad
    max += pad
    const ticks: number[] = []
    const steps = 4
    for (let i = 0; i <= steps; i++) ticks.push(min + ((max - min) * i) / steps)
    const span = Math.max(1, xMax - xMin)
    const approx = Math.max(2, Math.min(6, Math.round(plotW / 90)))
    const xTicks: number[] = []
    for (let i = 0; i < approx; i++) xTicks.push(xMin + (span * i) / Math.max(1, approx - 1))
    return { yMin: min, yMax: max, yTicks: ticks, xTicks }
  }, [candles, xMin, xMax, plotW])

  const xScale = (t: number) => plotLeft + ((t - xMin) / Math.max(1, xMax - xMin)) * plotW
  const yScale = (v: number) => plotTop + (1 - (v - yMin) / Math.max(1e-9, yMax - yMin)) * plotH

  const weekPx = (plotW * MS_PER_WEEK) / Math.max(1, xMax - xMin)
  const bodyW = Math.max(3, Math.min(22, weekPx * 0.55))

  return (
    <div ref={wrapRef} className="relative w-full" style={{ height: CHART_HEIGHT }}>
      {width > 0 && (
        <svg width={width} height={CHART_HEIGHT} className="overflow-visible">
          {yTicks.map((v) => (
            <line
              key={`g-${v}`}
              x1={plotLeft}
              x2={plotRight}
              y1={yScale(v)}
              y2={yScale(v)}
              stroke="var(--line)"
              strokeWidth={1}
            />
          ))}
          <line
            x1={plotLeft}
            x2={plotRight}
            y1={yScale(0)}
            y2={yScale(0)}
            stroke="var(--sea-ink-soft)"
            strokeDasharray="2 4"
            strokeWidth={1}
          />
          {yTicks.map((v) => (
            <text
              key={`yl-${v}`}
              x={plotLeft - 8}
              y={yScale(v)}
              textAnchor="end"
              dominantBaseline="middle"
              fill="var(--sea-ink-soft)"
              fontSize={11}
            >
              {formatDollars(v)}
            </text>
          ))}
          {xTicks.map((t) => (
            <text
              key={`xl-${t}`}
              x={xScale(t)}
              y={CHART_HEIGHT - 8}
              textAnchor="middle"
              fill="var(--sea-ink-soft)"
              fontSize={11}
            >
              {new Date(t).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })}
            </text>
          ))}

          {candles.map((c) => {
            const cx = xScale(c.weekStart + MS_PER_WEEK / 2)
            const yHigh = yScale(c.high)
            const yLow = yScale(c.low)
            const yOpen = yScale(c.open)
            const yClose = yScale(c.close)
            const bodyTop = Math.min(yOpen, yClose)
            const bodyBot = Math.max(yOpen, yClose)
            const bodyH = Math.max(2, bodyBot - bodyTop)
            const buyShare = c.totalMid > 0 ? c.buyMid / c.totalMid : 0.5
            const buyH = bodyH * buyShare
            const sellH = bodyH * (1 - buyShare)

            return (
              <g
                key={c.weekStart}
                onMouseEnter={(e) => {
                  setHovered(c)
                  const rect = wrapRef.current?.getBoundingClientRect()
                  if (rect) setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
                }}
                onMouseMove={(e) => {
                  const rect = wrapRef.current?.getBoundingClientRect()
                  if (rect) setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
                }}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: 'pointer' }}
              >
                <line
                  x1={cx}
                  x2={cx}
                  y1={yHigh}
                  y2={yLow}
                  stroke={WICK_STROKE}
                  strokeWidth={1.25}
                  strokeOpacity={0.85}
                />
                {buyH > 0.5 && (
                  <rect
                    x={cx - bodyW / 2}
                    y={bodyTop}
                    width={bodyW}
                    height={buyH}
                    fill={BUY_FILL}
                    fillOpacity={0.92}
                    stroke="var(--surface-strong)"
                    strokeWidth={0.75}
                  />
                )}
                {sellH > 0.5 && (
                  <rect
                    x={cx - bodyW / 2}
                    y={bodyTop + buyH}
                    width={bodyW}
                    height={sellH}
                    fill={SELL_FILL}
                    fillOpacity={0.92}
                    stroke="var(--surface-strong)"
                    strokeWidth={0.75}
                  />
                )}
                <rect
                  x={cx - Math.max(bodyW, 10) / 2}
                  y={Math.min(yHigh, bodyTop) - 4}
                  width={Math.max(bodyW, 10)}
                  height={Math.max(yLow, bodyBot) - Math.min(yHigh, bodyTop) + 8}
                  fill="transparent"
                />
              </g>
            )
          })}
        </svg>
      )}
      {hovered && (
        <div
          className="pointer-events-none absolute z-10"
          style={{
            left: Math.min(hoverPos.x + 12, Math.max(0, width - 220)),
            top: Math.max(0, hoverPos.y - 12),
          }}
        >
          <CandleTooltip candle={hovered} />
        </div>
      )}
    </div>
  )
}

export default function TradesTimelineChart({ bioguideId }: { bioguideId: string }) {
  const { data, isPending } = useQuery({
    queryKey: ['trades-timeline', bioguideId],
    queryFn: () => getTradesTimeline({ data: { bioguideId } }),
  })

  const [selected, setSelected] = useState<string | null>(null)
  const [window, setWindow] = useState<'cycle' | 'all'>('all')
  const [lens, setLens] = useState<Lens>('candles')
  const [eventMode, setEventMode] = useState<EventMode>('near')

  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const industry = selected ?? data?.defaultIndustry ?? null
  const active = industry ? data?.series[industry] : undefined

  const [xMin, xMax] = useMemo<[number, number]>(() => {
    const today = Date.now()
    const tradeDates = [
      ...(active?.points.map((p) => p.date) ?? []),
      ...(active?.candles.map((c) => c.weekStart) ?? []),
    ]
    if (window === 'cycle') return [currentCycleStart(), today]
    if (tradeDates.length === 0) {
      const billDates = (active?.bills ?? []).flatMap((b) =>
        b.introducedAt != null ? [b.introducedAt, b.votedAt] : [b.votedAt],
      )
      const earliest = billDates.length ? Math.min(...billDates) : today
      return [earliest, today]
    }
    return [Math.min(...tradeDates), today]
  }, [active, window])

  const visibleCandles = useMemo(
    () => (active?.candles ?? []).filter((c) => c.weekStart >= xMin && c.weekStart <= xMax),
    [active, xMin, xMax],
  )

  const cumulativeData = useMemo(() => {
    const pts = (active?.points ?? []).filter((p) => p.date >= xMin && p.date <= xMax)
    return pts.map((p) => ({
      ...p,
      band: [p.netLower, p.netUpper] as [number, number],
    }))
  }, [active, xMin, xMax])

  const visibleBills = useMemo(() => {
    if (!active || eventMode === 'hidden') return []
    const inWindow = active.bills.filter((b) => {
      const start = spanStart(b)
      const end = spanEnd(b)
      return end >= xMin && start <= xMax
    })
    if (eventMode === 'all') return inWindow
    const tradeDates = active.points.map((p) => p.date)
    if (tradeDates.length === 0) return []
    return inWindow.filter((b) => billNearTrade(b, tradeDates))
  }, [active, eventMode, xMin, xMax])

  const hasTradesInWindow =
    lens === 'candles' ? visibleCandles.length > 0 : cumulativeData.length > 0

  if (isPending) {
    return (
      <section className="island-shell mt-6 rounded-2xl p-6">
        <div className="h-64 animate-pulse rounded-lg bg-(--line)" />
      </section>
    )
  }
  if (!data || data.industries.length === 0 || !industry || !active) return null

  const label = data.industries.find((i) => i.industry === industry)?.label ?? industry

  return (
    <section className="island-shell mt-6 rounded-2xl p-6">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-(--sea-ink)">Trading Timeline</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border border-(--line) text-xs">
            {(
              [
                ['candles', 'Weekly candles'],
                ['cumulative', 'Cumulative net'],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                onClick={() => setLens(id)}
                className={`px-2.5 py-1 ${
                  lens === id
                    ? 'bg-(--lagoon-deep) font-medium text-white'
                    : 'text-(--sea-ink-soft) hover:bg-(--line)'
                }`}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="inline-flex overflow-hidden rounded-lg border border-(--line) text-xs">
            {(['cycle', 'all'] as const).map((w) => (
              <button
                key={w}
                onClick={() => setWindow(w)}
                className={`px-2.5 py-1 ${
                  window === w
                    ? 'bg-(--lagoon-deep) font-medium text-white'
                    : 'text-(--sea-ink-soft) hover:bg-(--line)'
                }`}
              >
                {w === 'cycle' ? 'This cycle' : 'All'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="mb-3 text-xs text-(--sea-ink-soft)">
        {lens === 'candles'
          ? `Weekly candlesticks of cumulative ${label} net — body = week change (BUY/SELL share); wick = disclosure range`
          : `Net disclosed trading in ${label} — bill intro→vote spans on the rail above`}
      </p>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {data.industries.map((i) => (
          <button
            key={i.industry}
            onClick={() => setSelected(i.industry)}
            className={`rounded-full px-3 py-1 text-xs transition ${
              i.industry === industry
                ? 'bg-(--lagoon-deep) font-medium text-white'
                : 'border border-(--line) text-(--sea-ink-soft) hover:border-(--lagoon-deep)'
            }`}
          >
            {i.label}
            {!i.hasTrades && <span className="opacity-60"> · votes only</span>}
          </button>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-(--sea-ink-soft)">Bill events</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-(--line) text-xs">
          {(
            [
              ['near', 'Near trades'],
              ['all', 'All'],
              ['hidden', 'Hidden'],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              onClick={() => setEventMode(id)}
              className={`px-2.5 py-1 ${
                eventMode === id
                  ? 'bg-(--lagoon-deep) font-medium text-white'
                  : 'text-(--sea-ink-soft) hover:bg-(--line)'
              }`}
            >
              {text}
            </button>
          ))}
        </div>
        {eventMode !== 'hidden' && (
          <span className="text-[11px] text-(--sea-ink-soft)">
            {visibleBills.length} bill{visibleBills.length === 1 ? '' : 's'}
            {eventMode === 'near' ? ' · overlapping ±45 days of a trade' : ''}
          </span>
        )}
      </div>

      <div>
        {mounted && eventMode !== 'hidden' && (
          <BillEventRail bills={visibleBills} xMin={xMin} xMax={xMax} />
        )}

        {mounted && !hasTradesInWindow && (
          <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-(--line) text-sm text-(--sea-ink-soft)">
            No mapped {label} trades in this time window
          </div>
        )}

        {mounted && hasTradesInWindow && lens === 'candles' && (
          <CandlestickChart candles={visibleCandles} xMin={xMin} xMax={xMax} />
        )}

        {mounted && hasTradesInWindow && lens === 'cumulative' && (
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart
              data={cumulativeData}
              margin={{ top: 8, right: CHART_RIGHT_MARGIN, bottom: 4, left: 4 }}
            >
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis
                type="number"
                dataKey="date"
                scale="time"
                domain={[xMin, xMax]}
                allowDataOverflow
                tickFormatter={(v) =>
                  new Date(v).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
                }
                tick={{ fill: 'var(--sea-ink-soft)', fontSize: 11 }}
                stroke="var(--line)"
              />
              <YAxis
                tickFormatter={formatDollars}
                tick={{ fill: 'var(--sea-ink-soft)', fontSize: 11 }}
                stroke="var(--line)"
                width={Y_AXIS_WIDTH}
              />
              <Tooltip content={<LineTooltip />} />
              <ReferenceLine y={0} stroke="var(--sea-ink-soft)" strokeDasharray="2 4" />
              <Area
                dataKey="band"
                stroke="none"
                fill="var(--lagoon)"
                fillOpacity={0.15}
                isAnimationActive={false}
                connectNulls
                activeDot={false}
              />
              <Line
                dataKey="netMid"
                type="stepAfter"
                stroke="var(--lagoon-deep)"
                strokeWidth={2}
                dot={{ r: 2.5, fill: 'var(--lagoon-deep)' }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--sea-ink-soft)">
        {lens === 'candles' ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-2 rounded-sm" style={{ background: BUY_FILL }} />
              BUY share of week
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-2 rounded-sm" style={{ background: SELL_FILL }} />
              SELL share of week
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-0.5 bg-(--sea-ink-soft)" />
              wick = disclosure range
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-(--lagoon-deep)" /> net disclosed trading
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded-sm bg-amber-600/60" />
          bill intro → vote
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[9px] font-semibold text-white">
            n
          </span>
          clustered votes
        </span>
        {(['yes', 'no', 'neutral'] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: MARKER_COLOR[k] }}
            />
            {MARKER_LABEL[k]}
          </span>
        ))}
      </div>
      <p className="mt-3 text-xs italic text-(--sea-ink-soft)">
        Timing proximity is not evidence of wrongdoing.
      </p>
    </section>
  )
}
