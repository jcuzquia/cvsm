// Builds a real congress.gov URL from a stored Bill id.
//
// Bill ids are stored as `${slug}-${number}-${congress}` (e.g. "HR-1234-118"),
// but congress.gov expects /bill/{congress}th-congress/{bill-type-slug}/{number}
// (e.g. https://www.congress.gov/bill/118th-congress/house-bill/1234).

// Maps the slug used in our bill id to the congress.gov URL bill-type segment.
const BILL_TYPE_URL_SEGMENT: Record<string, string> = {
  S: 'senate-bill',
  HR: 'house-bill',
  SJRES: 'senate-joint-resolution',
  HJRES: 'house-joint-resolution',
  SCONRES: 'senate-concurrent-resolution',
  HCONRES: 'house-concurrent-resolution',
  SRES: 'senate-resolution',
  HRES: 'house-resolution',
}

function ordinal(n: number): string {
  const rem100 = n % 100
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1:
      return `${n}st`
    case 2:
      return `${n}nd`
    case 3:
      return `${n}rd`
    default:
      return `${n}th`
  }
}

/**
 * Converts a stored Bill id ("HR-1234-118") into a congress.gov URL.
 * Returns a search fallback if the id can't be parsed.
 */
export function congressBillUrl(billId: string): string {
  const match = /^([A-Z]+)-(\d+)-(\d+)$/.exec(billId)
  if (match) {
    const [, slug, number, congress] = match
    const segment = BILL_TYPE_URL_SEGMENT[slug]
    if (segment) {
      return `https://www.congress.gov/bill/${ordinal(Number(congress))}-congress/${segment}/${number}`
    }
  }
  // Unknown format — fall back to a site search rather than a dead link.
  return `https://www.congress.gov/search?q=${encodeURIComponent(billId)}`
}
