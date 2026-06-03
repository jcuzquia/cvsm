import { prisma } from '#/db'
import { fetchHouseMembers, fetchHouseMemberByDistrict, fetchMemberById } from './congress-api'

const STATE_NAME_TO_ABBR: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA',
  Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA',
  Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD',
  Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS',
  Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH',
  'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC',
  'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA',
  'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN',
  Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA', Washington: 'WA',
  'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
}

function normalizeState(state: string): string {
  if (state.length === 2) return state.toUpperCase()
  return STATE_NAME_TO_ABBR[state] ?? state.toUpperCase().slice(0, 2)
}

function upsertData(member: NonNullable<Awaited<ReturnType<typeof fetchMemberById>>>) {
  return {
    fecCandidateId: member.identifiers?.fecIds?.[0] ?? null,
    name: member.name,
    state: normalizeState(member.state),
    district: member.district ?? 0,
    party: member.partyName ?? 'Unknown',
    startYear: member.terms?.[0]?.startYear ?? new Date().getFullYear(),
    imageUrl: member.depiction?.imageUrl ?? null,
    websiteUrl: member.officialWebsiteUrl ?? null,
  }
}

let seedInProgress = false

/**
 * Fetches all 435 House members from Congress.gov (2 paginated calls) and
 * upserts them into the DB. Called once when a district lookup misses.
 * Congress.gov /member ignores state/district filter params, so we must
 * fetch the full list and match locally.
 */
async function seedAllHouseMembers(): Promise<void> {
  if (seedInProgress) return
  seedInProgress = true
  try {
    const allMembers = []
    let offset = 0
    const limit = 250
    while (true) {
      const { members, total } = await fetchHouseMembers(offset, limit)
      allMembers.push(...members)
      offset += limit
      if (offset >= total || members.length === 0) break
    }
    for (const member of allMembers) {
      if (!member.bioguideId) continue
      const data = upsertData(member)
      await prisma.representative.upsert({
        where: { bioguideId: member.bioguideId },
        create: { bioguideId: member.bioguideId, ...data },
        update: data,
      })
    }
  } finally {
    seedInProgress = false
  }
}

/**
 * Finds a Representative in the DB by bioguide ID.
 * If not found, fetches from Congress.gov and upserts.
 */
export async function findOrSyncRepresentativeByBioguideId(
  bioguideId: string,
): Promise<boolean> {
  const existing = await prisma.representative.findUnique({
    where: { bioguideId },
    select: { id: true },
  })
  if (existing) return true

  const member = await fetchMemberById(bioguideId)
  if (!member) return false

  const data = upsertData(member)
  await prisma.representative.upsert({
    where: { bioguideId },
    create: { bioguideId, ...data },
    update: data,
  })
  return true
}

/**
 * Finds a Representative in the DB by district key (e.g. "CA-12").
 * If not found, fetches from Congress.gov and upserts.
 */
export async function findOrSyncRepresentativeByDistrict(
  _name: string,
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

  // Congress.gov /member ignores state/district filters — fetch all 435 and match locally
  await seedAllHouseMembers()

  const seeded = await prisma.representative.findFirst({
    where: {
      state: stateCode.toUpperCase(),
      district: parseInt(districtNum ?? '0', 10),
    },
    select: { bioguideId: true },
  })
  return seeded ?? null
}
