/**
 * Static list of FEC committee IDs for the major pro-Israel PACs.
 *
 * Every ID below was resolved and verified against the live OpenFEC committee
 * API (name + committee_type). This list was rebuilt from scratch (see ADR 0005)
 * after the previous version was found to be almost entirely fabricated — its
 * "AIPAC-affiliated local PAC" entries were random committee IDs (the DCCC, the
 * DNC, candidate committees, a cement company PAC) with invented comments, and
 * it was missing AIPAC's actual PAC entirely.
 *
 * Scope: the modern (post-2021) pro-Israel PAC core, which is where the money
 * now flows. AIPAC's pre-2021 "stealth" local-PAC network (Desert Caucus, etc.)
 * is omitted — those committees are largely defunct.
 *
 * Money is attributed by matching a contribution's `contributor_id` against this
 * list (AIPAC's PAC is a conduit, so earmarked donations carry its ID). The FEC
 * `contributor_committee_id` *filter* is silently ignored by the API and must
 * not be used. United Democracy Project files independent expenditures on
 * Schedule E (fetched separately).
 *
 * To add a committee: search FEC.gov, confirm the name + PAC committee_type
 * (Q/N/O/W), and add the verified committee_id with its canonical name.
 */

export const PRO_ISRAEL_PAC_COMMITTEE_IDS: string[] = [
  // ── AIPAC ─────────────────────────────────────────────────────────────────
  'C00797670', // AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE PAC (AIPAC PAC — conduit)
  'C00799031', // UNITED DEMOCRACY PROJECT (AIPAC super PAC — Schedule E IEs)

  // ── Other major pro-Israel PACs ───────────────────────────────────────────
  'C00710848', // DMFI PAC (Democratic Majority for Israel)
  'C00699470', // PRO-ISRAEL AMERICA PAC
  'C00740936', // PRO-ISRAEL AMERICA ACTION FUND
  'C00247403', // NORPAC
  'C00345132', // REPUBLICAN JEWISH COALITION PAC (RJC-PAC)
  'C00139659', // JOINT ACTION COMMITTEE FOR POLITICAL AFFAIRS (JACPAC)
  'C00135541', // TO PROTECT OUR HERITAGE PAC
  'C00127811', // U.S. ISRAEL PAC (USI PAC)
  'C00815753', // J STREET ACTION FUND (liberal pro-Israel; distinct from AIPAC)
]

/**
 * The FEC committee ID for AIPAC's super PAC (United Democracy Project).
 * This committee files independent expenditures on Schedule E — money spent
 * on a candidate's behalf without coordination with the campaign.
 */
export const UNITED_DEMOCRACY_PROJECT_ID = 'C00799031'

/**
 * Display names per committee ID — used for the funding drill-down. For the
 * bundled stream the receipt's contributor_name is the *individual* donor, so
 * we label the line with the conduit PAC's name from here instead.
 */
export const PRO_ISRAEL_PAC_NAMES: Record<string, string> = {
  C00797670: 'AIPAC PAC',
  C00799031: 'United Democracy Project (AIPAC)',
  C00710848: 'DMFI PAC',
  C00699470: 'Pro-Israel America PAC',
  C00740936: 'Pro-Israel America Action Fund',
  C00247403: 'NORPAC',
  C00345132: 'Republican Jewish Coalition PAC',
  C00139659: 'JACPAC',
  C00135541: 'To Protect Our Heritage PAC',
  C00127811: 'U.S. Israel PAC',
  C00815753: 'J Street Action Fund',
}
