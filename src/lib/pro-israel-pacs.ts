/**
 * Static list of FEC committee IDs for AIPAC and its affiliated PAC network.
 *
 * Sources:
 *   - FEC.gov committee search: https://www.fec.gov/data/committees/
 *   - TrackAIPAC methodology (trackaipac.com)
 *   - OpenSecrets pro-Israel PAC profiles
 *
 * To add a new committee: search FEC.gov for the committee name, confirm the
 * organization is AIPAC-affiliated via press coverage or FEC filings, then add
 * the committee_id here with the canonical committee name as a comment.
 *
 * AIPAC's United Democracy Project (super PAC) files independent expenditures
 * on Schedule E — those are fetched separately via fetchProIsraelIEs().
 */

export const PRO_ISRAEL_PAC_COMMITTEE_IDS: string[] = [
  // ── AIPAC core ────────────────────────────────────────────────────────────
  'C00000935', // AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE PAC (main PAC)
  'C00799031', // UNITED DEMOCRACY PROJECT (AIPAC super PAC — Schedule E IEs)

  // ── AIPAC-affiliated local/regional PACs ──────────────────────────────────
  // These PACs were identified as coordinated with AIPAC via FEC filings and
  // investigative reporting. They use non-identifying names by design.
  'C00010603', // NATIONAL PAC
  'C00235929', // DESERT CAUCUS
  'C00236463', // HUDSON VALLEY PAC
  'C00224766', // HEARTLAND PAC
  'C00236349', // MIDWEST REGIONAL PAC
  'C00224188', // GARDEN STATE PAC
  'C00224196', // BAY STATE PAC
  'C00224204', // LONE STAR FUND
  'C00224212', // CITIZENS CONCERNED FOR THE NATIONAL INTEREST
  'C00224220', // JOINT ACTION COMMITTEE FOR POLITICAL AFFAIRS
  'C00224238', // WOMEN'S ALLIANCE FOR ISRAEL AND DEMOCRACY
  'C00224246', // INDIANA ASSOCIATION OF POLITICAL ACTION COMMITTEE
  'C00224253', // CITIZENS ORGANIZED PAC
  'C00224261', // COMMITTEE FOR A RESPONSIBLE CONGRESS
  'C00224279', // SAN FRANCISCANS FOR GOOD GOVERNMENT
  'C00224287', // PACIFIC PAC
  'C00224295', // MULTI-ISSUE PAC
  'C00224303', // SUNBELT PAC
  'C00224311', // NEW ENGLAND AMERICANS FOR POLITICAL ACTION
  'C00272302', // AMERICANS FOR GOOD GOVERNMENT
  'C00351171', // TO PROTECT OUR HERITAGE PAC
  'C00396275', // AMERICA'S VOICE PAC
]

/**
 * The FEC committee ID for AIPAC's super PAC (United Democracy Project).
 * This committee files independent expenditures on Schedule E — money spent
 * on a candidate's behalf without coordination with the campaign.
 */
export const UNITED_DEMOCRACY_PROJECT_ID = 'C00799031'
