export const WATCHLIST_INDUSTRIES = [
  'defense',
  'pharma',
  'oil-gas',
  'finance-banking',
  'tech',
  'pro-israel-pacs',
  'real-estate',
] as const

export type WatchlistIndustry = (typeof WATCHLIST_INDUSTRIES)[number]

export const WATCHLIST_INDUSTRY_LABELS: Record<WatchlistIndustry, string> = {
  defense: 'Defense',
  pharma: 'Pharmaceuticals',
  'oil-gas': 'Oil & Gas',
  'finance-banking': 'Finance & Banking',
  tech: 'Technology',
  'pro-israel-pacs': 'Pro-Israel PACs',
  'real-estate': 'Real Estate',
}
