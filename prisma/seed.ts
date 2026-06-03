import { PrismaClient } from '../src/generated/prisma/client.js'
import { PrismaPg } from '@prisma/adapter-pg'

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! })
const prisma = new PrismaClient({ adapter })

async function main() {
  console.log('🌱 Seeding sample data...')

  // Clear all existing data in dependency order
  await prisma.followTheMoneyScore.deleteMany()
  await prisma.llmSummary.deleteMany()
  await prisma.stockTrade.deleteMany()
  await prisma.tickerSector.deleteMany()
  await prisma.fundingSource.deleteMany()
  await prisma.representativeVote.deleteMany()
  await prisma.bill.deleteMany()
  await prisma.representative.deleteMany()

  // ── Representatives ────────────────────────────────────────────────────────

  const alexandra = await prisma.representative.create({
    data: {
      bioguideId: 'C000001',
      fecCandidateId: 'H2CA15001',
      name: 'Alexandra Chen',
      state: 'CA',
      district: 15,
      party: 'Democrat',
      startYear: 2016,
      prominenceRank: 3,
      imageUrl: 'https://placehold.co/128x128/4fbcb2/ffffff?text=AC',
      websiteUrl: 'https://example.gov/chen',
      lastSyncedVotesAt: new Date(),
      lastSyncedTradesAt: new Date(),
      lastSyncedFinanceAt: new Date(),
    },
  })

  const robert = await prisma.representative.create({
    data: {
      bioguideId: 'H000001',
      fecCandidateId: 'H2TX23001',
      name: 'Robert Hayes',
      state: 'TX',
      district: 23,
      party: 'Republican',
      startYear: 2012,
      prominenceRank: 12,
      imageUrl: 'https://placehold.co/128x128/3a5f4a/ffffff?text=RH',
      websiteUrl: 'https://example.gov/hayes',
      lastSyncedVotesAt: new Date(),
      lastSyncedTradesAt: new Date(),
      lastSyncedFinanceAt: new Date(),
    },
  })

  console.log(`  ✓ Created 2 representatives`)

  // ── Bills ──────────────────────────────────────────────────────────────────

  const bills = await Promise.all([
    prisma.bill.create({ data: { id: 'HR-1234-118', title: 'Affordable Insulin Act of 2024', policyArea: 'Health', watchlistIndustry: 'pharma', summaryLlm: 'Caps out-of-pocket insulin costs at $35/month for all Americans, including those with private insurance.', introducedAt: new Date('2024-01-15') } }),
    prisma.bill.create({ data: { id: 'HR-2891-118', title: 'Defense Modernization and AI Investment Act', policyArea: 'Armed Forces and National Security', watchlistIndustry: 'defense', summaryLlm: 'Allocates $42 billion for next-generation weapons systems and artificial intelligence integration across all military branches.', introducedAt: new Date('2024-02-03') } }),
    prisma.bill.create({ data: { id: 'HR-3102-118', title: 'Clean Energy Transition Act', policyArea: 'Energy', watchlistIndustry: 'oil-gas', summaryLlm: 'Phases out federal subsidies for oil and gas extraction over 10 years while expanding tax credits for solar and wind energy.', introducedAt: new Date('2024-02-20') } }),
    prisma.bill.create({ data: { id: 'HR-4456-118', title: 'Financial Innovation and Consumer Protection Act', policyArea: 'Finance and Financial Sector', watchlistIndustry: 'finance-banking', summaryLlm: 'Creates a new regulatory framework for cryptocurrency exchanges and strengthens consumer protections against predatory lending.', introducedAt: new Date('2024-03-08') } }),
    prisma.bill.create({ data: { id: 'HR-5001-118', title: 'Big Tech Accountability Act', policyArea: 'Science, Technology, Communications', watchlistIndustry: 'tech', summaryLlm: 'Requires large technology platforms to submit to annual third-party audits of algorithmic recommendation systems and data privacy practices.', introducedAt: new Date('2024-03-22') } }),
    prisma.bill.create({ data: { id: 'HR-5678-118', title: 'Prescription Drug Price Transparency Act', policyArea: 'Health', watchlistIndustry: 'pharma', summaryLlm: 'Mandates pharmaceutical companies disclose drug manufacturing costs and justify price increases exceeding inflation.', introducedAt: new Date('2024-04-10') } }),
    prisma.bill.create({ data: { id: 'HR-6123-118', title: 'Offshore Drilling Expansion Act', policyArea: 'Energy', watchlistIndustry: 'oil-gas', summaryLlm: 'Opens 12 million acres of federal offshore waters to new oil and gas leasing through 2040.', introducedAt: new Date('2024-04-25') } }),
    prisma.bill.create({ data: { id: 'HR-7200-118', title: 'Housing Affordability and Zoning Reform Act', policyArea: 'Housing and Community Development', watchlistIndustry: 'real-estate', summaryLlm: 'Provides federal incentives to states and cities that eliminate single-family-only zoning within commuting distance of major employment centers.', introducedAt: new Date('2024-05-14') } }),
    prisma.bill.create({ data: { id: 'HR-7891-118', title: 'Veterans Mental Health Expansion Act', policyArea: 'Armed Forces and National Security', watchlistIndustry: 'defense', summaryLlm: 'Doubles funding for VA mental health services and removes barriers to accessing care for veterans with other-than-honorable discharges.', introducedAt: new Date('2024-05-28') } }),
    prisma.bill.create({ data: { id: 'HR-8234-118', title: 'Child Tax Credit Expansion Act', policyArea: 'Economics and Public Finance', watchlistIndustry: null, summaryLlm: 'Permanently expands the Child Tax Credit to $3,600 per child and makes it fully refundable for low-income families.', introducedAt: new Date('2024-06-11') } }),
    prisma.bill.create({ data: { id: 'HR-8901-118', title: 'Medicare Drug Negotiation Expansion Act', policyArea: 'Health', watchlistIndustry: 'pharma', summaryLlm: 'Expands Medicare\'s authority to directly negotiate drug prices to cover all drugs, not just the initial 10 covered under the Inflation Reduction Act.', introducedAt: new Date('2024-06-25') } }),
    prisma.bill.create({ data: { id: 'HR-9100-118', title: 'Critical Infrastructure Cybersecurity Act', policyArea: 'Science, Technology, Communications', watchlistIndustry: 'tech', summaryLlm: 'Establishes mandatory cybersecurity standards for operators of critical infrastructure including power grids, water systems, and financial networks.', introducedAt: new Date('2024-07-08') } }),
  ])

  console.log(`  ✓ Created ${bills.length} bills`)

  // ── Votes — Alexandra Chen ─────────────────────────────────────────────────

  const chenVotes = [
    { billId: 'HR-1234-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-03-15') },
    { billId: 'HR-2891-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-03-22') },
    { billId: 'HR-3102-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-04-02') },
    { billId: 'HR-4456-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-04-18') },
    { billId: 'HR-5001-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-04-30') },
    { billId: 'HR-5678-118', voteCast: 'Nay', partyVote: 'Yea', votedAt: new Date('2024-05-15') }, // voted against party
    { billId: 'HR-6123-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-05-28') },
    { billId: 'HR-7200-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-06-12') },
    { billId: 'HR-7891-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-06-20') },
    { billId: 'HR-8234-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-07-01') },
    { billId: 'HR-8901-118', voteCast: 'Nay', partyVote: 'Yea', votedAt: new Date('2024-07-15') }, // voted against party
    { billId: 'HR-9100-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-07-22') },
  ]

  for (const v of chenVotes) {
    await prisma.representativeVote.create({
      data: { representativeId: alexandra.id, ...v },
    })
  }

  // ── Votes — Robert Hayes ───────────────────────────────────────────────────

  const hayesVotes = [
    { billId: 'HR-1234-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-03-15') },
    { billId: 'HR-2891-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-03-22') },
    { billId: 'HR-3102-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-04-02') },
    { billId: 'HR-4456-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-04-18') },
    { billId: 'HR-5001-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-04-30') },
    { billId: 'HR-5678-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-05-15') },
    { billId: 'HR-6123-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-05-28') },
    { billId: 'HR-7200-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-06-12') },
    { billId: 'HR-7891-118', voteCast: 'Yea', partyVote: 'Yea', votedAt: new Date('2024-06-20') },
    { billId: 'HR-8234-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-07-01') },
    { billId: 'HR-8901-118', voteCast: 'Nay', partyVote: 'Nay', votedAt: new Date('2024-07-15') },
    { billId: 'HR-9100-118', voteCast: 'Yea', partyVote: 'Nay', votedAt: new Date('2024-07-22') }, // voted against party
  ]

  for (const v of hayesVotes) {
    await prisma.representativeVote.create({
      data: { representativeId: robert.id, ...v },
    })
  }

  console.log(`  ✓ Created ${chenVotes.length + hayesVotes.length} votes`)

  // ── Funding Sources — Alexandra Chen ──────────────────────────────────────

  await prisma.fundingSource.createMany({
    data: [
      { representativeId: alexandra.id, industryName: 'Pharmaceuticals', openSecretsCode: 'H4300', amount: 340000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Pharmaceuticals', openSecretsCode: 'H4300', amount: 280000n, electionCycle: 2022, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Technology', openSecretsCode: 'B09', amount: 520000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Technology', openSecretsCode: 'B09', amount: 390000n, electionCycle: 2022, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Finance & Banking', openSecretsCode: 'F07', amount: 210000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Finance & Banking', openSecretsCode: 'F07', amount: 175000n, electionCycle: 2022, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Real Estate', openSecretsCode: 'F10', amount: 145000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: alexandra.id, industryName: 'Lawyers & Lobbyists', openSecretsCode: 'K01', amount: 410000n, electionCycle: 2024, isWatchlist: false },
      { representativeId: alexandra.id, industryName: 'Education', openSecretsCode: 'W04', amount: 98000n, electionCycle: 2024, isWatchlist: false },
      { representativeId: alexandra.id, industryName: 'Labor Unions', openSecretsCode: 'P04', amount: 275000n, electionCycle: 2024, isWatchlist: false },
    ],
  })

  // ── Funding Sources — Robert Hayes ────────────────────────────────────────

  await prisma.fundingSource.createMany({
    data: [
      { representativeId: robert.id, industryName: 'Oil & Gas', openSecretsCode: 'E01', amount: 580000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Oil & Gas', openSecretsCode: 'E01', amount: 490000n, electionCycle: 2022, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Defense', openSecretsCode: 'D01', amount: 420000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Defense', openSecretsCode: 'D01', amount: 380000n, electionCycle: 2022, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Finance & Banking', openSecretsCode: 'F07', amount: 310000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Real Estate', openSecretsCode: 'F10', amount: 265000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Pharmaceuticals', openSecretsCode: 'H4300', amount: 190000n, electionCycle: 2024, isWatchlist: true },
      { representativeId: robert.id, industryName: 'Agriculture', openSecretsCode: 'A01', amount: 340000n, electionCycle: 2024, isWatchlist: false },
      { representativeId: robert.id, industryName: 'Lawyers & Lobbyists', openSecretsCode: 'K01', amount: 155000n, electionCycle: 2024, isWatchlist: false },
      { representativeId: robert.id, industryName: 'Construction', openSecretsCode: 'C02', amount: 120000n, electionCycle: 2024, isWatchlist: false },
    ],
  })

  console.log(`  ✓ Created funding sources`)

  // ── Ticker Sectors ─────────────────────────────────────────────────────────

  await prisma.tickerSector.createMany({
    data: [
      { ticker: 'PFE', gicsSector: 'PHARMACEUTICAL PREPARATIONS', watchlistIndustry: 'pharma' },
      { ticker: 'MRNA', gicsSector: 'PHARMACEUTICAL PREPARATIONS', watchlistIndustry: 'pharma' },
      { ticker: 'LLY', gicsSector: 'PHARMACEUTICAL PREPARATIONS', watchlistIndustry: 'pharma' },
      { ticker: 'XOM', gicsSector: 'CRUDE PETROLEUM & NATURAL GAS', watchlistIndustry: 'oil-gas' },
      { ticker: 'CVX', gicsSector: 'CRUDE PETROLEUM & NATURAL GAS', watchlistIndustry: 'oil-gas' },
      { ticker: 'RTX', gicsSector: 'GUIDED MISSILES & SPACE VEHICLES', watchlistIndustry: 'defense' },
      { ticker: 'LMT', gicsSector: 'AIRCRAFT & PARTS', watchlistIndustry: 'defense' },
      { ticker: 'NVDA', gicsSector: 'SEMICONDUCTORS & RELATED DEVICES', watchlistIndustry: 'tech' },
      { ticker: 'MSFT', gicsSector: 'PREPACKAGED SOFTWARE', watchlistIndustry: 'tech' },
      { ticker: 'JPM', gicsSector: 'NATIONAL COMMERCIAL BANKS', watchlistIndustry: 'finance-banking' },
      { ticker: 'BAC', gicsSector: 'NATIONAL COMMERCIAL BANKS', watchlistIndustry: 'finance-banking' },
      { ticker: 'SPG', gicsSector: 'REAL ESTATE INVESTMENT TRUSTS', watchlistIndustry: 'real-estate' },
    ],
  })

  // ── Stock Trades — Alexandra Chen ─────────────────────────────────────────

  await prisma.stockTrade.createMany({
    data: [
      { representativeId: alexandra.id, ticker: 'NVDA', gicsSector: 'SEMICONDUCTORS & RELATED DEVICES', watchlistIndustry: 'tech', tradeDate: new Date('2024-01-08'), amountRange: '$50,001 - $100,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/001' },
      { representativeId: alexandra.id, ticker: 'MSFT', gicsSector: 'PREPACKAGED SOFTWARE', watchlistIndustry: 'tech', tradeDate: new Date('2024-02-14'), amountRange: '$15,001 - $50,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/002' },
      { representativeId: alexandra.id, ticker: 'PFE', gicsSector: 'PHARMACEUTICAL PREPARATIONS', watchlistIndustry: 'pharma', tradeDate: new Date('2024-03-05'), amountRange: '$1,001 - $15,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/003' },
      { representativeId: alexandra.id, ticker: 'JPM', gicsSector: 'NATIONAL COMMERCIAL BANKS', watchlistIndustry: 'finance-banking', tradeDate: new Date('2024-04-22'), amountRange: '$15,001 - $50,000', direction: 'SELL', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/004' },
      { representativeId: alexandra.id, ticker: 'SPG', gicsSector: 'REAL ESTATE INVESTMENT TRUSTS', watchlistIndustry: 'real-estate', tradeDate: new Date('2024-05-30'), amountRange: '$1,001 - $15,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/005' },
      { representativeId: alexandra.id, ticker: 'MRNA', gicsSector: 'PHARMACEUTICAL PREPARATIONS', watchlistIndustry: 'pharma', tradeDate: new Date('2024-06-15'), amountRange: '$50,001 - $100,000', direction: 'SELL', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/006' },
    ],
  })

  // ── Stock Trades — Robert Hayes ────────────────────────────────────────────

  await prisma.stockTrade.createMany({
    data: [
      { representativeId: robert.id, ticker: 'XOM', gicsSector: 'CRUDE PETROLEUM & NATURAL GAS', watchlistIndustry: 'oil-gas', tradeDate: new Date('2024-01-15'), amountRange: '$100,001 - $250,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/007' },
      { representativeId: robert.id, ticker: 'CVX', gicsSector: 'CRUDE PETROLEUM & NATURAL GAS', watchlistIndustry: 'oil-gas', tradeDate: new Date('2024-02-28'), amountRange: '$50,001 - $100,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/008' },
      { representativeId: robert.id, ticker: 'LMT', gicsSector: 'AIRCRAFT & PARTS', watchlistIndustry: 'defense', tradeDate: new Date('2024-03-18'), amountRange: '$15,001 - $50,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/009' },
      { representativeId: robert.id, ticker: 'RTX', gicsSector: 'GUIDED MISSILES & SPACE VEHICLES', watchlistIndustry: 'defense', tradeDate: new Date('2024-04-09'), amountRange: '$50,001 - $100,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/010' },
      { representativeId: robert.id, ticker: 'PFE', gicsSector: 'PHARMACEUTICAL PREPARATIONS', watchlistIndustry: 'pharma', tradeDate: new Date('2024-05-20'), amountRange: '$1,001 - $15,000', direction: 'SELL', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/011' },
      { representativeId: robert.id, ticker: 'BAC', gicsSector: 'NATIONAL COMMERCIAL BANKS', watchlistIndustry: 'finance-banking', tradeDate: new Date('2024-07-02'), amountRange: '$15,001 - $50,000', direction: 'BUY', isFlagged: true, disclosureUrl: 'https://disclosures.house.gov/sample/012' },
    ],
  })

  console.log(`  ✓ Created stock trades`)

  // ── Follow the Money Scores ────────────────────────────────────────────────

  await prisma.followTheMoneyScore.createMany({
    data: [
      { representativeId: alexandra.id, industry: 'pharma', score: 31, cycle: 2024, computedAt: new Date() },
      { representativeId: alexandra.id, industry: 'tech', score: 74, cycle: 2024, computedAt: new Date() },
      { representativeId: alexandra.id, industry: 'finance-banking', score: 48, cycle: 2024, computedAt: new Date() },
      { representativeId: alexandra.id, industry: 'real-estate', score: 55, cycle: 2024, computedAt: new Date() },
      { representativeId: alexandra.id, industry: 'oil-gas', score: 12, cycle: 2024, computedAt: new Date() },
      { representativeId: alexandra.id, industry: 'defense', score: 22, cycle: 2024, computedAt: new Date() },
      { representativeId: robert.id, industry: 'oil-gas', score: 88, cycle: 2024, computedAt: new Date() },
      { representativeId: robert.id, industry: 'defense', score: 82, cycle: 2024, computedAt: new Date() },
      { representativeId: robert.id, industry: 'finance-banking', score: 67, cycle: 2024, computedAt: new Date() },
      { representativeId: robert.id, industry: 'pharma', score: 58, cycle: 2024, computedAt: new Date() },
      { representativeId: robert.id, industry: 'real-estate', score: 71, cycle: 2024, computedAt: new Date() },
      { representativeId: robert.id, industry: 'tech', score: 34, cycle: 2024, computedAt: new Date() },
    ],
  })

  console.log(`  ✓ Created Follow the Money scores`)

  // ── LLM Summaries ──────────────────────────────────────────────────────────

  await prisma.llmSummary.create({
    data: {
      representativeId: alexandra.id,
      generatedAt: new Date(),
      content: {
        workingOn: [
          'Sponsored the Affordable Insulin Act (HR-1234), which caps out-of-pocket insulin costs at $35/month for all Americans.',
          'Co-sponsored the Big Tech Accountability Act (HR-5001), requiring annual third-party audits of algorithmic recommendation systems.',
          'Introduced the Housing Affordability and Zoning Reform Act (HR-7200), offering federal incentives to cities that reform single-family zoning.',
        ],
        whoFundsThem: [
          'Received $520,000 from the technology industry in the 2024 election cycle.',
          'Received $340,000 from pharmaceutical companies in the 2024 election cycle.',
          'Received $410,000 from lawyers and lobbyists in the 2024 election cycle.',
          'Received $210,000 from the finance and banking industry in the 2024 election cycle.',
          'Received $275,000 from labor unions in the 2024 election cycle.',
        ],
        whatTheyOwn: [
          'Purchased NVIDIA stock ($50,001–$100,000) while receiving $520,000 from the technology industry.',
          'Purchased Microsoft stock ($15,001–$50,000) while receiving technology industry donations.',
          'Purchased Pfizer stock ($1,001–$15,000) while receiving $340,000 from pharmaceutical companies.',
        ],
        thePattern:
          'Received $340,000 from pharmaceutical companies. Voted against HR-5678 (Prescription Drug Price Transparency Act) and against HR-8901 (Medicare Drug Negotiation Expansion Act), both of which would have imposed requirements on pharmaceutical pricing. Voted in favor of HR-1234 (Affordable Insulin Act) on March 15, 2024.',
      },
    },
  })

  await prisma.llmSummary.create({
    data: {
      representativeId: robert.id,
      generatedAt: new Date(),
      content: {
        workingOn: [
          'Co-sponsored the Defense Modernization and AI Investment Act (HR-2891), allocating $42 billion for next-generation weapons systems.',
          'Sponsored the Offshore Drilling Expansion Act (HR-6123), opening 12 million acres of federal offshore waters to new oil and gas leasing.',
          'Co-sponsored the Veterans Mental Health Expansion Act (HR-7891), doubling VA mental health funding.',
        ],
        whoFundsThem: [
          'Received $580,000 from oil and gas companies in the 2024 election cycle.',
          'Received $420,000 from the defense industry in the 2024 election cycle.',
          'Received $340,000 from agricultural interests in the 2024 election cycle.',
          'Received $310,000 from the finance and banking industry in the 2024 election cycle.',
          'Received $265,000 from real estate interests in the 2024 election cycle.',
        ],
        whatTheyOwn: [
          'Purchased Exxon Mobil stock ($100,001–$250,000) while receiving $580,000 from oil and gas companies.',
          'Purchased Chevron stock ($50,001–$100,000) while receiving oil and gas industry donations.',
          'Purchased Lockheed Martin stock ($15,001–$50,000) while receiving $420,000 from the defense industry.',
        ],
        thePattern:
          'Received $580,000 from oil and gas companies. Voted in favor of HR-6123 (Offshore Drilling Expansion Act) on May 28, 2024, which opens federal offshore waters to new oil and gas leasing. Voted against HR-3102 (Clean Energy Transition Act) on April 2, 2024, which would have phased out federal subsidies for oil and gas extraction.',
      },
    },
  })

  console.log(`  ✓ Created LLM summaries`)
  console.log('')
  console.log('✅ Seed complete.')
  console.log('   Sample representatives:')
  console.log(`   → /representative/C000001  (Alexandra Chen, CA-15)`)
  console.log(`   → /representative/H000001  (Robert Hayes, TX-23)`)
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
