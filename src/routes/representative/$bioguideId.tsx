import { createFileRoute, notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { prisma } from '#/db'
import { findOrSyncRepresentativeByBioguideId } from '#/server/congress/member-lookup'
import FundingLayer from '#/features/dashboard/funding/FundingLayer'
import VotingLayer from '#/features/dashboard/voting/VotingLayer'
import TradesLayer from '#/features/dashboard/trades/TradesLayer'
import FollowTheMoneyScore from '#/features/dashboard/score/FollowTheMoneyScore'
import LlmSummaryPanel from '#/features/dashboard/summary/LlmSummaryPanel'

const getRepresentative = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    // Fetch from Congress.gov and upsert if not already in DB
    const found = await findOrSyncRepresentativeByBioguideId(data.bioguideId)
    if (!found) throw notFound()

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
  const { bioguideId } = Route.useParams()

  return (
    <main className="page-wrap px-4 pb-16 pt-8">
      {/* Header */}
      <header className="mb-8 flex items-start gap-4">
        {rep.imageUrl && (
          <img
            src={rep.imageUrl}
            alt={rep.name}
            className="h-16 w-16 rounded-full object-cover ring-2 ring-(--line)"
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
              className="mt-1 inline-block text-xs text-(--lagoon-deep) hover:underline"
            >
              Official website ↗
            </a>
          )}
        </div>
      </header>

      {/* Main grid */}
      <div className="grid gap-6 lg:grid-cols-3">

        {/* Layer 1 — Funding Sources (2/3 width) */}
        <section className="island-shell rounded-2xl p-6 lg:col-span-2">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">
            Funding Sources
          </h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">
            Top donor industries from FEC filings
          </p>
          <FundingLayer bioguideId={bioguideId} />
        </section>

        {/* Follow the Money Score (1/3 width) */}
        <section className="island-shell rounded-2xl p-6">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">
            Follow the Money
          </h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">
            Donor–vote alignment by industry
          </p>
          <FollowTheMoneyScore bioguideId={bioguideId} />
        </section>

        {/* Layer 2 — Voting Record (2/3 width) */}
        <section className="island-shell rounded-2xl p-6 lg:col-span-2">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">
            Voting Record
          </h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">
            Last 20 votes with bill summaries
          </p>
          <VotingLayer bioguideId={bioguideId} />
        </section>

        {/* Layer 3 — Stock Trades (1/3 width) */}
        <section className="island-shell rounded-2xl p-6">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">
            Stock Trades
          </h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">
            STOCK Act disclosures · last 12 months
          </p>
          <TradesLayer bioguideId={bioguideId} />
        </section>
      </div>

      {/* LLM Summary */}
      <section className="island-shell mt-6 rounded-2xl p-6">
        <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">
          Summary
        </h2>
        <p className="mb-4 text-xs text-(--sea-ink-soft)">
          Plain-English overview — all facts from public record, no conclusions drawn
        </p>
        <LlmSummaryPanel bioguideId={bioguideId} />
      </section>
    </main>
  )
}
