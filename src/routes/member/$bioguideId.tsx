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

const getMember = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ bioguideId: z.string() }))
  .handler(async ({ data }) => {
    const found = await findOrSyncRepresentativeByBioguideId(data.bioguideId)
    if (!found) throw notFound()

    const member = await prisma.representative.findUnique({
      where: { bioguideId: data.bioguideId },
    })
    if (!member) throw notFound()
    return member
  })

export const Route = createFileRoute('/member/$bioguideId')({
  loader: ({ params }) =>
    getMember({ data: { bioguideId: params.bioguideId } }),
  component: MemberDashboard,
  notFoundComponent: () => (
    <main className="page-wrap px-4 py-12 text-center">
      <p className="text-(--sea-ink-soft)">Member not found.</p>
    </main>
  ),
})

function MemberDashboard() {
  const member = Route.useLoaderData()
  const { bioguideId } = Route.useParams()
  const isHouse = member.chamber === 'house'

  const subtitle = isHouse
    ? `${member.state}-${member.district} · ${member.party}`
    : `Senator · ${member.state} · ${member.party}`

  return (
    <main className="page-wrap px-4 pb-16 pt-8">
      <header className="mb-8 flex items-start gap-4">
        {member.imageUrl && (
          <img
            src={member.imageUrl}
            alt={member.name}
            className="h-16 w-16 rounded-full object-cover ring-2 ring-(--line)"
          />
        )}
        <div>
          <p className="island-kicker mb-1">{subtitle}</p>
          <h1 className="display-title text-3xl font-bold text-(--sea-ink) sm:text-4xl">
            {member.name}
          </h1>
          {member.websiteUrl && (
            <a
              href={member.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-xs text-(--lagoon-deep) hover:underline"
            >
              Official website ↗
            </a>
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="island-shell rounded-2xl p-6 lg:col-span-2">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">Funding Sources</h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">Top donor industries from FEC filings</p>
          <FundingLayer bioguideId={bioguideId} />
        </section>

        <section className="island-shell rounded-2xl p-6">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">Follow the Money</h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">Donor–vote alignment by industry</p>
          <FollowTheMoneyScore bioguideId={bioguideId} />
        </section>

        <section className="island-shell rounded-2xl p-6 lg:col-span-2">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">Voting Record</h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">Last 20 votes with bill summaries</p>
          {isHouse ? (
            <VotingLayer bioguideId={bioguideId} />
          ) : (
            <p className="text-sm text-(--sea-ink-soft)">
              Senate voting record not yet available.
            </p>
          )}
        </section>

        <section className="island-shell rounded-2xl p-6">
          <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">Stock Trades</h2>
          <p className="mb-4 text-xs text-(--sea-ink-soft)">STOCK Act disclosures · last 12 months</p>
          <TradesLayer bioguideId={bioguideId} />
        </section>
      </div>

      <section className="island-shell mt-6 rounded-2xl p-6">
        <h2 className="mb-1 text-lg font-semibold text-(--sea-ink)">Summary</h2>
        <p className="mb-4 text-xs text-(--sea-ink-soft)">
          Plain-English overview — all facts from public record, no conclusions drawn
        </p>
        <LlmSummaryPanel bioguideId={bioguideId} />
      </section>
    </main>
  )
}
