/**
 * Recency weights for the Follow the Money score.
 * Current election cycle = 1.0, previous = 0.5, older = excluded.
 */
export const CYCLE_WEIGHTS: Record<number, number> = {
  0: 1.0, // offset from current cycle
  1: 0.5, // one cycle ago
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
