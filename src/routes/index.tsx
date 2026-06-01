import { createFileRoute } from '@tanstack/react-router'
import LookupForm from '#/features/lookup/LookupForm'

export const Route = createFileRoute('/')({ component: HomePage })

function HomePage() {
  return (
    <main className="page-wrap px-4 pb-8 pt-14">
      <section className="island-shell rise-in relative overflow-hidden rounded-[2rem] px-6 py-10 sm:px-10 sm:py-14">
        <div className="pointer-events-none absolute -left-20 -top-24 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(79,184,178,0.32),transparent_66%)]" />
        <div className="pointer-events-none absolute -bottom-20 -right-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(47,106,74,0.18),transparent_66%)]" />

        <p className="island-kicker mb-3">Civic Lens</p>
        <h1 className="display-title mb-4 max-w-2xl text-4xl leading-[1.02] font-bold tracking-tight text-[var(--sea-ink)] sm:text-5xl">
          Who represents you — and who funds them?
        </h1>
        <p className="mb-8 max-w-xl text-base text-(--sea-ink-soft) sm:text-lg">
          Enter your address to see your US House representative's funding
          sources, voting record, and stock trades — all from public records.
        </p>

        <LookupForm />
      </section>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          [
            'Funding Sources',
            'Top donor industries and PAC contributors from FEC filings.',
          ],
          [
            'Voting Record',
            'Last 20 votes with plain-English bill summaries and party comparison.',
          ],
          [
            'Stock Trades',
            'STOCK Act disclosures flagged when trades overlap with donor industries.',
          ],
        ].map(([title, desc], i) => (
          <article
            key={title}
            className="island-shell feature-card rise-in rounded-2xl p-5"
            style={{ animationDelay: `${i * 90 + 80}ms` }}
          >
            <h2 className="mb-2 text-base font-semibold text-[var(--sea-ink)]">
              {title}
            </h2>
            <p className="m-0 text-sm text-[var(--sea-ink-soft)]">{desc}</p>
          </article>
        ))}
      </section>
    </main>
  )
}
