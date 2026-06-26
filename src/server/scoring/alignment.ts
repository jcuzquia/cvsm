// Shared directional-alignment logic, used by both the stored Follow the Money
// Score (computeScoresForRepresentative) and the live Vote Drill-Down
// (getVotesByIndustry) so the two never diverge.

// Minimum countable votes before an alignment rate is shown. Below this floor a
// rate computed on 1–2 votes is noise, so we report "insufficient voting record".
// Lowered 5 → 4 (ADR 0008): the Central Mechanism Test resolves more bills to
// neutral, so the floor was relaxed one notch to recover coverage without
// admitting the noisiest 3-vote rates.
export const MIN_COUNTABLE_VOTES = 4

export type Stance = 'pro' | 'anti' | 'neutral'

// House votes come in two affirmative/negative vocabularies: "Yea"/"Nay"
// (recorded votes) and "Aye"/"No" (Committee of the Whole). Normalize both.
function voteDirection(voteCast: string): 'aye' | 'no' | null {
  const v = voteCast.trim().toLowerCase()
  if (v === 'yea' || v === 'aye' || v === 'yes') return 'aye'
  if (v === 'nay' || v === 'no') return 'no'
  return null // Present / Not Voting / abstentions
}

// A vote carries directional meaning only when the bill is classified pro/anti
// (not neutral) for the industry and the Member cast an affirmative/negative vote.
export function isCountable(stance: Stance | null | undefined, voteCast: string): boolean {
  if (!stance || stance === 'neutral') return false
  return voteDirection(voteCast) !== null
}

// Favorable = affirmative vote on an industry-benefiting bill, or negative on a harming one.
export function isFavorable(stance: Stance, voteCast: string): boolean {
  const dir = voteDirection(voteCast)
  if (dir === null) return false
  return (stance === 'pro' && dir === 'aye') || (stance === 'anti' && dir === 'no')
}

// Per-vote label for the drill-down table.
export function favorableLabel(
  stance: Stance | null | undefined,
  voteCast: string,
): 'yes' | 'no' | 'neutral' {
  if (!isCountable(stance, voteCast)) return 'neutral'
  return isFavorable(stance as Stance, voteCast) ? 'yes' : 'no'
}

export interface AlignmentSummary {
  countableVotes: number
  favorableVotes: number
  /** favorable / countable, or null when below MIN_COUNTABLE_VOTES */
  alignmentRate: number | null
  hasSufficientRecord: boolean
}

export function summarizeAlignment(
  votes: Array<{ stance: Stance | null | undefined; voteCast: string }>,
): AlignmentSummary {
  let countableVotes = 0
  let favorableVotes = 0
  for (const v of votes) {
    if (!isCountable(v.stance, v.voteCast)) continue
    countableVotes++
    if (isFavorable(v.stance as Stance, v.voteCast)) favorableVotes++
  }
  const hasSufficientRecord = countableVotes >= MIN_COUNTABLE_VOTES
  return {
    countableVotes,
    favorableVotes,
    alignmentRate: hasSufficientRecord ? favorableVotes / countableVotes : null,
    hasSufficientRecord,
  }
}
