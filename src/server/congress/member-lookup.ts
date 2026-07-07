import { prisma } from '#/db'
import { fetchHouseMembers, fetchMemberById } from './congress-api'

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
  // Chamber comes from the member's most recent term (member.chamber), not from
  // whether they have a district: at-large House members (AK, DE, ND, SD, VT,
  // WY) have no district yet are Representatives. The old district === null
  // shortcut mis-chambered them as senators, sending vote-sync down the wrong
  // path and breaking FEC candidate lookup (which filters by office).
  return {
    fecCandidateId: member.identifiers?.fecIds?.[0] ?? null,
    name: member.name,
    chamber: member.chamber,
    state: normalizeState(member.state),
    district: member.district ?? 0,
    party: member.partyName ?? 'Unknown',
    startYear: member.terms?.[0]?.startYear ?? new Date().getFullYear(),
    imageUrl: member.depiction?.imageUrl ?? null,
    websiteUrl: member.officialWebsiteUrl ?? null,
  }
}

let seedInProgress = false
let senateSeedInProgress = false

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
 * Seeds ALL current members of Congress (House + Senate) in one paginated pass.
 * Congress.gov's /member endpoint ignores the chamber filter and returns all
 * ~535 members; chamber is taken from each member's most recent term
 * (member.chamber), which correctly handles at-large House members that have no
 * district. Idempotent upsert by bioguideId. Used by the Vote
 * Corpus backfill so every member exists before roll-call votes are inserted.
 */
export async function seedAllMembers(): Promise<{ house: number; senate: number }> {
  const allMembers = []
  let offset = 0
  const limit = 250
  while (true) {
    const { members, total } = await fetchHouseMembers(offset, limit)
    allMembers.push(...members)
    offset += limit
    if (offset >= total || members.length === 0) break
  }

  let house = 0
  let senate = 0
  for (const member of allMembers) {
    if (!member.bioguideId) continue
    const isSenator = member.chamber === 'senate'
    const data = {
      fecCandidateId: member.identifiers?.fecIds?.[0] ?? null,
      name: member.name,
      chamber: member.chamber,
      state: normalizeState(member.state),
      district: member.district ?? 0,
      party: member.partyName ?? 'Unknown',
      startYear: member.terms?.[0]?.startYear ?? new Date().getFullYear(),
      imageUrl: member.depiction?.imageUrl ?? null,
      websiteUrl: member.officialWebsiteUrl ?? null,
    }
    await prisma.representative.upsert({
      where: { bioguideId: member.bioguideId },
      create: { bioguideId: member.bioguideId, ...data },
      update: data,
    })
    if (isSenator) senate++
    else house++
  }
  return { house, senate }
}

export interface MemberCard {
  bioguideId: string
  name: string
  party: string
  chamber: string
  state: string
  district: number
  imageUrl: string | null
}

/**
 * Returns the 2 senators for a state from DB (fast path) or Congress.gov.
 *
 * The Congress.gov /member endpoint ignores chamber and state filter params —
 * it returns all 535 members. Senators are identified by their most recent
 * term's chamber (member.chamber), not by district — at-large House members
 * also lack a district. We paginate through the full list and upsert senators.
 */
export async function findOrSyncSenatorsByState(stateCode: string): Promise<MemberCard[]> {
  const state = stateCode.toUpperCase()

  // Only use the fast path once the full 100-senator seed has run.
  // If we have ≥ 90 senators in the DB, all states are covered.
  const totalSenators = await prisma.representative.count({ where: { chamber: 'senate' } })
  if (totalSenators >= 90) {
    return prisma.representative.findMany({
      where: { state, chamber: 'senate' },
      select: { bioguideId: true, name: true, party: true, chamber: true, state: true, district: true, imageUrl: true },
    })
  }

  if (!senateSeedInProgress) {
    senateSeedInProgress = true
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

      // Chamber comes from the most recent term (m.chamber), not district —
      // at-large House members also have district === null.
      const senators = allMembers.filter((m) => m.bioguideId && m.chamber === 'senate')
      for (const senator of senators) {
        const data = {
          fecCandidateId: senator.identifiers?.fecIds?.[0] ?? null,
          name: senator.name,
          chamber: 'senate',
          state: normalizeState(senator.state),
          district: 0,
          party: senator.partyName ?? 'Unknown',
          startYear: senator.terms?.[0]?.startYear ?? new Date().getFullYear(),
          imageUrl: senator.depiction?.imageUrl ?? null,
          websiteUrl: senator.officialWebsiteUrl ?? null,
        }
        await prisma.representative.upsert({
          where: { bioguideId: senator.bioguideId },
          create: { bioguideId: senator.bioguideId, ...data },
          update: data,
        })
      }
    } finally {
      senateSeedInProgress = false
    }
  }

  return prisma.representative.findMany({
    where: { state, chamber: 'senate' },
    select: { bioguideId: true, name: true, party: true, chamber: true, state: true, district: true, imageUrl: true },
  })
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
