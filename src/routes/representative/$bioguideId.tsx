import { createFileRoute, notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'

const getRepresentative = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const rep = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
    })
    if (!rep) throw notFound()
    return rep
  })

export const Route = createFileRoute('/representative/$bioguideId')({
  loader: ({ params }) =>
    getRepresentative({ data: { bioguideId: params.bioguideId } }),
  component: RepresentativeDashboard,
  notFoundComponent: () => (
    <main className="page-wrap px-4 py-12 text-center">
      <p className="text-(--sea-ink-soft)">Representative not found.</p>
    </main>
  ),
})

function RepresentativeDashboard() {
  const rep = Route.useLoaderData()

  return (
    <main className="page-wrap px-4 pb-16 pt-8">
      <header className="mb-8 flex items-start gap-4">
        {rep.imageUrl && (
          <img
            src={rep.imageUrl}
            alt={rep.name}
            className="h-16 w-16 rounded-full object-cover"
          />
        )}
        <div>
          <p className="island-kicker mb-1">
            {rep.state}-{rep.district} · {rep.party}
          </p>
          <h1 className="display-title text-3xl font-bold text-(--sea-ink) sm:text-4xl">
            {rep.name}
          </h1>
          {rep.websiteUrl && (
            <a
              href={rep.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 text-xs text-(--lagoon-deep) hover:underline"
            >
              Official website
            </a>
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Layer 1 — Funding Sources */}
        <section className="island-shell rounded-2xl p-6 lg:col-span-2">
          <h2 className="mb-4 text-lg font-semibold text-(--sea-ink)">
            Funding Sources
          </h2>
          <p className="text-sm text-(--sea-ink-soft)">
            Campaign finance data loading…
          </p>
        </section>

        {/* Follow the Money Score */}
        <section className="island-shell rounded-2xl p-6">
          <h2 className="mb-4 text-lg font-semibold text-(--sea-ink)">
            Follow the Money
          </h2>
          <p className="text-sm text-(--sea-ink-soft)">Score loading…</p>
        </section>

        {/* Layer 2 — Voting Record */}
        <section className="island-shell rounded-2xl p-6 lg:col-span-2">
          <h2 className="mb-4 text-lg font-semibold text-(--sea-ink)">
            Voting Record
          </h2>
          <p className="text-sm text-(--sea-ink-soft)">
            Recent votes loading…
          </p>
        </section>

        {/* Layer 3 — Stock Trades */}
        <section className="island-shell rounded-2xl p-6">
          <h2 className="mb-4 text-lg font-semibold text-(--sea-ink)">
            Stock Trades
          </h2>
          <p className="text-sm text-(--sea-ink-soft)">
            STOCK Act disclosures loading…
          </p>
        </section>
      </div>

      {/* LLM Summary — streams in separately */}
      <section className="island-shell mt-6 rounded-2xl p-6">
        <h2 className="mb-4 text-lg font-semibold text-(--sea-ink)">
          Summary
        </h2>
        <p className="text-sm text-(--sea-ink-soft)">Generating summary…</p>
      </section>
    </main>
  )
}
