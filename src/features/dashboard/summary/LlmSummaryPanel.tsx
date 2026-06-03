import { useQuery } from '@tanstack/react-query'
import { getSummary } from './summary-fn'

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--sea-ink-soft)">
        {title}
      </h3>
      <ul className="space-y-1.5">
        {items.map((item, i) => (
          <li key={i} className="text-sm text-(--sea-ink) leading-relaxed">
            • {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function LlmSummaryPanel({ bioguideId }: { bioguideId: string }) {
  const { data: summary, isPending } = useQuery({
    queryKey: ['summary', bioguideId],
    queryFn: () => getSummary({ data: { bioguideId } }),
  })

  if (isPending) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 w-24 animate-pulse rounded bg-[var(--line)]" />
            <div className="h-4 animate-pulse rounded bg-[var(--line)]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--line)]" />
          </div>
        ))}
      </div>
    )
  }

  if (!summary) {
    return (
      <p className="text-sm text-(--sea-ink-soft)">
        Summary not yet generated for this representative.
      </p>
    )
  }

  return (
    <div className="space-y-5">
      <Section title="What they've been working on" items={summary.content.workingOn} />
      <Section title="Who funds them" items={summary.content.whoFundsThem} />
      <Section title="What they own" items={summary.content.whatTheyOwn} />

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--sea-ink-soft)">
          The pattern
        </h3>
        <p className="text-sm text-(--sea-ink) leading-relaxed">
          {summary.content.thePattern}
        </p>
      </div>

      <p className="text-xs text-(--sea-ink-soft)">
        Generated {new Date(summary.generatedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.
        All data from public records.
      </p>
    </div>
  )
}
