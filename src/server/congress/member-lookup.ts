import { prisma } from '#/db'
import { fetchHouseMembers, fetchMemberById } from './congress-api'

/**
 * Finds a Representative in the DB by name + district key (e.g. "CA-12").
 * If not found, fetches from Congress.gov and upserts.
 */
export async function findOrSyncRepresentativeByDistrict(
  name: string,
  districtKey: string,
): Promise<{ bioguideId: string } | null> {
  const [stateCode, districtNum] = districtKey.split('-')
  if (!stateCode) return null

  // Try DB first (fast path)
  const existing = await prisma.representative.findFirst({
    where: {
      state: stateCode.toUpperCase(),
      district: parseInt(districtNum ?? '0', 10),
    },
    select: { bioguideId: true },
  })
  if (existing) return existing

  // Fetch from Congress.gov and seed DB
  const { members } = await fetchHouseMembers(0, 250)
  const match = members.find(
    (m) =>
      m.state?.toUpperCase() === stateCode.toUpperCase() &&
      m.district === parseInt(districtNum ?? '0', 10),
  )
  if (!match) return null

  await prisma.representative.upsert({
    where: { bioguideId: match.bioguideId },
    create: {
      bioguideId: match.bioguideId,
      fecCandidateId: match.identifiers?.fecIds?.[0] ?? null,
      name: match.name,
      state: match.state,
      district: match.district ?? 0,
      party: match.partyName ?? 'Unknown',
      startYear: match.terms?.[0]?.startYear ?? new Date().getFullYear(),
      imageUrl: match.depiction?.imageUrl ?? null,
      websiteUrl: match.officialWebsiteUrl ?? null,
    },
    update: {
      fecCandidateId: match.identifiers?.fecIds?.[0] ?? null,
      name: match.name,
      party: match.partyName ?? 'Unknown',
      imageUrl: match.depiction?.imageUrl ?? null,
      websiteUrl: match.officialWebsiteUrl ?? null,
    },
  })

  return { bioguideId: match.bioguideId }
}
