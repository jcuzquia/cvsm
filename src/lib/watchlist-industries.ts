export const WATCHLIST_INDUSTRIES = [
  'defense',
  'pharma',
  'oil-gas',
  'finance-banking',
  'tech',
  'foreign-interest-pacs',
  'real-estate',
] as const

export type WatchlistIndustry = (typeof WATCHLIST_INDUSTRIES)[number]

export const WATCHLIST_INDUSTRY_LABELS: Record<WatchlistIndustry, string> = {
  defense: 'Defense',
  pharma: 'Pharmaceuticals',
  'oil-gas': 'Oil & Gas',
  'finance-banking': 'Finance & Banking',
  tech: 'Technology',
  'foreign-interest-pacs': 'Foreign-Interest PACs',
  'real-estate': 'Real Estate',
}
