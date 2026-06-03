import type { WatchlistIndustry } from '#/lib/watchlist-industries'

/**
 * Maps Congress.gov policy area labels to watchlist industries.
 * Source: https://api.congress.gov/ (policyArea field on bills)
 * A policy area may map to multiple industries (e.g. a bill covering both
 * defense and tech procurement). Null means no watchlist relevance.
 */
export const POLICY_AREA_TO_WATCHLIST: Record<
  string,
  WatchlistIndustry[] | null
> = {
  // Defense
  'Armed Forces and National Security': ['defense'],
  'Emergency Management': ['defense'],
  'International Affairs': ['defense', 'foreign-interest-pacs'],

  // Pharma / Health
  Health: ['pharma'],
  'Health Care': ['pharma'],
  'Medical Research': ['pharma'],

  // Energy / Oil & Gas
  Energy: ['oil-gas'],
  'Environmental Protection': ['oil-gas'],

  // Finance & Banking
  'Finance and Financial Sector': ['finance-banking'],
  'Economics and Public Finance': ['finance-banking'],
  'Commerce, Trade and Finance': ['finance-banking'],
  Banking: ['finance-banking'],
  Housing: ['finance-banking', 'real-estate'],

  // Technology
  'Science, Technology, Communications': ['tech'],
  'Computers and Information Technology': ['tech'],

  // Real Estate
  'Real Property': ['real-estate'],
  'Housing and Community Development': ['real-estate'],

  // Foreign Interest PACs
  'Foreign Policy': ['foreign-interest-pacs'],
  'International Organizations': ['foreign-interest-pacs'],

  // No watchlist relevance
  Agriculture: null,
  Animals: null,
  Arts: null,
  'Civil Rights and Liberties': null,
  'Congress Members': null,
  Crime: null,
  Education: null,
  'Families and Children': null,
  'Government Operations': null,
  'Immigration and Refugee Issues': null,
  Labor: null,
  Law: null,
  'Native Americans': null,
  'Public Lands and Natural Resources': null,
  'Religion and Community': null,
  'Social Sciences and History': null,
  'Social Welfare': null,
  'Sports and Recreation': null,
  Transportation: null,
  'Water Resources Development': null,
}

export function getWatchlistIndustriesForPolicyArea(
  policyArea: string | null | undefined,
): WatchlistIndustry[] {
  if (!policyArea) return []
  return POLICY_AREA_TO_WATCHLIST[policyArea] ?? []
}
