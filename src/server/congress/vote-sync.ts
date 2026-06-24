import { prisma } from '#/db'
import { fetchBillDetails } from './congress-api'
import { enrichBillIfNeeded } from '#/server/llm/bill-classify'

const CLERK_BASE = 'https://clerk.house.gov/evs'
const GOVTRACK_BASE = 'https://www.govtrack.us/api/v2'
const VOTES_WANTED = 20
const STALENESS_MS = 24 * 60 * 60 * 1000

interface ClerkVote {
  year: number
  roll: number
  date: string
  legisNum: string
  question: string
  result: string
  voteCast: string
}

// Maps GovTrack bill_type to { slug used in our bill ID, congressType used for Congress.gov API }
const GOVTRACK_BILL_TYPE: Record<string, { slug: string; congressType: string }> = {
  senate_bill:                  { slug: 'S',       congressType: 's' },
  house_bill:                   { slug: 'HR',      congressType: 'hr' },
  senate_joint_resolution:      { slug: 'SJRES',   congressType: 'sjres' },
  house_joint_resolution:       { slug: 'HJRES',   congressType: 'hjres' },
  senate_concurrent_resolution: { slug: 'SCONRES', congressType: 'sconres' },
  house_concurrent_resolution:  { slug: 'HCONRES', congressType: 'hconres' },
  senate_resolution:            { slug: 'SRES',    congressType: 'sres' },
  house_resolution:             { slug: 'HRES',    congressType: 'hres' },
}

async function getLatestRollNumber(year: number): Promise<number> {
  let lo = 1
  let hi = 700
  let lastGood = 0
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const url = `${CLERK_BASE}/${year}/roll${String(mid).padStart(3, '0')}.xml`
    const res = await fetch(url, { method: 'HEAD' })
    if (res.ok) { lastGood = mid; lo = mid + 1 } else { hi = mid - 1 }
  }
  return lastGood
}

function parseLegisNum(legisNum: string): { billType: string; billNumber: string } | null {
  const clean = legisNum.trim().toUpperCase()
  const patterns: Array<[RegExp, string]> = [
    [/^H R (\d+)$/, 'hr'],
    [/^H J RES (\d+)$/, 'hjres'],
    [/^H CON RES (\d+)$/, 'hconres'],
    [/^H RES (\d+)$/, 'hres'],
    [/^S (\d+)$/, 's'],
    [/^S J RES (\d+)$/, 'sjres'],
    [/^S CON RES (\d+)$/, 'sconres'],
    [/^S RES (\d+)$/, 'sres'],
  ]
  for (const [re, type] of patterns) {
    const m = clean.match(re)
    if (m) return { billType: type, billNumber: m[1] }
  }
  return null
}

async function fetchMemberVotesFromClerk(bioguideId: string): Promise<ClerkVote[]> {
  const currentYear = new Date().getFullYear()
  const years = [currentYear, currentYear - 1]
  const votes: ClerkVote[] = []

  for (const year of years) {
    if (votes.length >= VOTES_WANTED) break
    const maxRoll = await getLatestRollNumber(year)
    if (maxRoll === 0) continue

    for (let roll = maxRoll; roll >= 1; roll--) {
      if (votes.length >= VOTES_WANTED) break
      const url = `${CLERK_BASE}/${year}/roll${String(roll).padStart(3, '0')}.xml`
      try {
        const res = await fetch(url)
        if (!res.ok) continue
        const xml = await res.text()

        const voteTypeMatch = xml.match(/<vote-type>([^<]+)<\/vote-type>/)
        if (voteTypeMatch?.[1]?.toUpperCase().includes('QUORUM')) continue

        const memberRe = new RegExp(
          `<legislator[^>]*name-id="${bioguideId}"[^>]*>[^<]*</legislator><vote>([^<]+)</vote>`,
        )
        const memberMatch = xml.match(memberRe)
        if (!memberMatch) continue

        const voteCast = memberMatch[1].trim()
        const get = (tag: string) =>
          xml.match(new RegExp(`<${tag}>([^<]*)<\/${tag}>`))?.[1]?.trim() ?? ''

        votes.push({
          year,
          roll,
          date: get('action-date'),
          legisNum: get('legis-num'),
          question: get('vote-question'),
          result: get('vote-result'),
          voteCast,
        })
      } catch {
        // skip unreadable rolls
      }
    }
  }
  return votes
}

async function getGovTrackPersonId(bioguideId: string, state: string): Promise<number | null> {
  try {
    const res = await fetch(
      `${GOVTRACK_BASE}/role?current=true&state=${state}&role_type=senator&limit=10`,
    )
    if (!res.ok) return null
    const data = await res.json()
    const role = data.objects?.find((r: any) => r.person?.bioguideid === bioguideId)
    if (!role) return null
    const id = role.person?.link?.split('/').pop()
    return id ? parseInt(id, 10) : null
  } catch {
    return null
  }
}

export async function syncSenateVotesViaGovTrack(
  representativeId: number,
  bioguideId: string,
  state: string,
  maxBillVotes: number = VOTES_WANTED,
): Promise<void> {
  const govtrackId = await getGovTrackPersonId(bioguideId, state)
  if (!govtrackId) return

  const fetchLimit = Math.max(100, maxBillVotes * 3)
  const res = await fetch(
    `${GOVTRACK_BASE}/vote_voter?person=${govtrackId}&limit=${fetchLimit}&order_by=-created`,
  )
  if (!res.ok) return
  const data = await res.json()

  const billVoterEntries = (data.objects as any[])
    .filter((v) => v.vote?.related_bill != null)
    .slice(0, maxBillVotes)

  for (const v of billVoterEntries) {
    try {
      const billRes = await fetch(`${GOVTRACK_BASE}/bill/${v.vote.related_bill}`)
      if (!billRes.ok) continue
      const bill = await billRes.json()

      const typeInfo = GOVTRACK_BILL_TYPE[bill.bill_type]
      if (!typeInfo) continue

      const congress: number = bill.congress
      const billId = `${typeInfo.slug}-${bill.number}-${congress}`

      const existingBill = await prisma.bill.findUnique({ where: { id: billId } })
      if (!existingBill) {
        const details = await fetchBillDetails(congress, typeInfo.congressType, String(bill.number))
        await prisma.bill.upsert({
          where: { id: billId },
          create: {
            id: billId,
            title: details?.title ?? bill.title_without_number ?? `${typeInfo.slug} ${bill.number}`,
            policyArea: details?.policyArea ?? null,
            watchlistIndustry: null,
            introducedAt: details?.introducedDate ? new Date(details.introducedDate) : null,
          },
          update: {},
        })
      }

      await enrichBillIfNeeded(billId)

      const votedAt = new Date(v.vote.created)
      await prisma.representativeVote.upsert({
        where: { representativeId_billId: { representativeId, billId } },
        create: {
          representativeId,
          billId,
          voteCast: v.option.value,
          partyVote: null,
          votedAt: isNaN(votedAt.getTime()) ? new Date() : votedAt,
        },
        update: {
          voteCast: v.option.value,
          votedAt: isNaN(votedAt.getTime()) ? new Date() : votedAt,
        },
      })
    } catch {
      // skip individual vote errors
    }
  }
}

export async function syncHouseVotesFromClerk(
  representativeId: number,
  bioguideId: string,
): Promise<void> {
  const clerkVotes = await fetchMemberVotesFromClerk(bioguideId)

  for (const cv of clerkVotes) {
    const parsed = parseLegisNum(cv.legisNum)
    if (!parsed) continue

    const congress = cv.year >= 2025 ? 119 : 118
    const billId = `${parsed.billType.toUpperCase()}-${parsed.billNumber}-${congress}`

    const existingBill = await prisma.bill.findUnique({ where: { id: billId } })
    if (!existingBill) {
      const details = await fetchBillDetails(congress, parsed.billType, parsed.billNumber)
      await prisma.bill.upsert({
        where: { id: billId },
        create: {
          id: billId,
          title: details?.title ?? cv.legisNum,
          policyArea: details?.policyArea ?? null,
          watchlistIndustry: null,
          introducedAt: details?.introducedDate ? new Date(details.introducedDate) : null,
        },
        update: {},
      })
    }

    await enrichBillIfNeeded(billId)

    const votedAt = new Date(cv.date)
    await prisma.representativeVote.upsert({
      where: { representativeId_billId: { representativeId, billId } },
      create: {
        representativeId,
        billId,
        voteCast: cv.voteCast,
        partyVote: null,
        votedAt: isNaN(votedAt.getTime()) ? new Date() : votedAt,
      },
      update: {
        voteCast: cv.voteCast,
        votedAt: isNaN(votedAt.getTime()) ? new Date() : votedAt,
      },
    })
  }
}

export async function syncVotesForRepresentative(
  representativeId: number,
  bioguideId: string,
): Promise<void> {
  const rep = await prisma.representative.findUnique({
    where: { id: representativeId },
    select: { lastSyncedVotesAt: true, chamber: true, state: true },
  })
  if (!rep) return

  const isStale =
    !rep.lastSyncedVotesAt ||
    Date.now() - rep.lastSyncedVotesAt.getTime() > STALENESS_MS
  if (!isStale) return

  if (rep.chamber === 'senate') {
    await syncSenateVotesViaGovTrack(representativeId, bioguideId, rep.state)
  } else {
    await syncHouseVotesFromClerk(representativeId, bioguideId)
  }

  await prisma.representative.update({
    where: { id: representativeId },
    data: { lastSyncedVotesAt: new Date() },
  })
}
