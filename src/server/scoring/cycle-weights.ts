/**
 * Cycle weights for the Follow the Money score.
 *
 * FLAT over a rolling 8-year window (4 two-year cycles): every cycle in the
 * window counts at full weight, anything older is excluded. This encodes the
 * "influence persists" principle (see CONTEXT.md "Funding Lookback Window") and
 * keeps Network Money Deployed equal to the raw summed FEC dollars, so it stays
 * reconcilable against the source. (Previously a steep recency decay —
 * 1.0/0.5/0 — which both contradicted that principle and turned the deployed
 * figure into a synthetic, un-checkable number.)
 */
export const CYCLE_WEIGHTS: Record<number, number> = {
  0: 1.0, // current cycle
  1: 1.0, // 2 years ago
  2: 1.0, // 4 years ago
  3: 1.0, // 6 years ago (reaches any sitting senator's seating election)
}

export function getCurrentCycle(): number {
  const year = new Date().getFullYear()
  // Election cycles are even years; round down to nearest even
  return year % 2 === 0 ? year : year - 1
}

export function getCycleWeight(cycle: number): number {
  const current = getCurrentCycle()
  const offset = Math.floor((current - cycle) / 2)
  return CYCLE_WEIGHTS[offset] ?? 0
}
