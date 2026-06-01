import type { WatchlistIndustry } from '#/lib/watchlist-industries'

/**
 * Maps Massive.com (formerly Polygon.io) SIC description strings to watchlist industries.
 * The API returns sic_description in uppercase (e.g. "PHARMACEUTICAL PREPARATIONS").
 * Matching is case-insensitive substring matching against these keywords.
 */
const SIC_KEYWORD_MAP: Array<{ keywords: string[]; industry: WatchlistIndustry }> = [
  {
    keywords: ['pharmaceutical', 'drug', 'biotech', 'medical device', 'health care', 'hospital'],
    industry: 'pharma',
  },
  {
    keywords: ['petroleum', 'crude oil', 'natural gas', 'coal', 'drilling', 'refin'],
    industry: 'oil-gas',
  },
  {
    keywords: ['bank', 'financial', 'investment', 'securities', 'insurance', 'mortgage', 'credit'],
    industry: 'finance-banking',
  },
  {
    keywords: ['software', 'computer', 'semiconductor', 'internet', 'data processing', 'telecom', 'wireless'],
    industry: 'tech',
  },
  {
    keywords: ['real estate', 'reit', 'property', 'apartment', 'residential'],
    industry: 'real-estate',
  },
  {
    keywords: ['defense', 'missile', 'ordnance', 'aircraft', 'guided missile', 'military'],
    industry: 'defense',
  },
]

export function getWatchlistIndustryForGics(
  sicDescription: string | null | undefined,
): WatchlistIndustry | null {
  if (!sicDescription) return null
  const lower = sicDescription.toLowerCase()
  for (const { keywords, industry } of SIC_KEYWORD_MAP) {
    if (keywords.some((kw) => lower.includes(kw))) return industry
  }
  return null
}
