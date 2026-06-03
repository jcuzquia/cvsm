import { prisma } from '#/db'
import { fetchBillDetails } from './congress-api'

const CLERK_BASE = 'https://clerk.house.gov/evs'
const VOTES_WANTED = 20
const STALENESS_MS = 24 * 60 * 60 * 1000 // 24 hours

interface ClerkVote {
  year: number
  roll: number
  date: string
  legisNum: string
  question: string
  result: string
  voteCast: string
}

async function getLatestRollNumber(year: number): Promise<number> {
  // Binary search for the highest existing roll number
  let lo = 1
  let hi = 700
  let lastGood = 0

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const url = `${CLERK_BASE}/${year}/roll${String(mid).padStart(3, '0')}.xml`
    const res = await fetch(url, { method: 'HEAD' })
    if (res.ok) {
      lastGood = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return lastGood
}

function parseLegisNum(legisNum: string): {
  billType: string
  billNumber: string
} | null {
  // e.g. "H R 6047" → { billType: 'hr', billNumber: '6047' }
  //      "H CON RES 14" → { billType: 'hconres', billNumber: '14' }
  //      "H RES 123" → { billType: 'hres', billNumber: '123' }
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

async function fetchMemberVotesFromClerk(
  bioguideId: string,
): Promise<ClerkVote[]> {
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

        // Skip procedural quorum calls
        const voteTypeMatch = xml.match(/<vote-type>([^<]+)<\/vote-type>/)
        if (voteTypeMatch?.[1]?.toUpperCase().includes('QUORUM')) continue

        // Find this member's vote by bioguide ID
        const memberRe = new RegExp(
          `<legislator[^>]*name-id="${bioguideId}"[^>]*>[^<]*</legislator><vote>([^<]+)</vote>`,
        )
        const memberMatch = xml.match(memberRe)
        if (!memberMatch) continue

        const voteCast = memberMatch[1].trim()

        // Extract metadata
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
        // Skip unreadable rolls
      }
    }
  }

  return votes
}

export async function syncVotesForRepresentative(
  representativeId: number,
  bioguideId: string,
): Promise<void> {
  const rep = await prisma.representative.findUnique({
    where: { id: representativeId },
    select: { lastSyncedVotesAt: true },
  })

  const isStale =
    !rep?.lastSyncedVotesAt ||
    Date.now() - rep.lastSyncedVotesAt.getTime() > STALENESS_MS

  if (!isStale) return

  const clerkVotes = await fetchMemberVotesFromClerk(bioguideId)

  for (const cv of clerkVotes) {
    const parsed = parseLegisNum(cv.legisNum)
    if (!parsed) continue

    // Build a stable bill ID from congress + type + number
    // Determine congress from year (119th = 2025-2026, 118th = 2023-2024)
    const congress = cv.year >= 2025 ? 119 : 118
    const billId = `${parsed.billType.toUpperCase()}-${parsed.billNumber}-${congress}`

    // Upsert bill (fetch details only if not already cached)
    const existingBill = await prisma.bill.findUnique({ where: { id: billId } })
    if (!existingBill) {
      const details = await fetchBillDetails(
        congress,
        parsed.billType,
        parsed.billNumber,
      )
      await prisma.bill.upsert({
        where: { id: billId },
        create: {
          id: billId,
          title: details?.title ?? cv.legisNum,
          policyArea: details?.policyArea ?? null,
          watchlistIndustry: null,
          introducedAt: details?.introducedDate
            ? new Date(details.introducedDate)
            : null,
        },
        update: {},
      })
    }

    // Parse date from "21-May-2026" format
    const votedAt = new Date(cv.date)

    // Upsert vote
    await prisma.representativeVote.upsert({
      where: {
        representativeId_billId: {
          representativeId,
          billId,
        },
      },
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

  await prisma.representative.update({
    where: { id: representativeId },
    data: { lastSyncedVotesAt: new Date() },
  })
}
