/**
 * Static allowlists of FEC committee IDs for the major PACs in each watchlist
 * industry (see ADR 0005). Replaces the brittle employer-name keyword matcher,
 * which produced false positives (e.g. a campaign's own bank, "Amalgamated
 * Bank", being counted as finance-industry money).
 *
 * This mirrors the proven pro-Israel approach in `pro-israel-pacs.ts`: exact
 * committee-ID matching, not fuzzy name matching. It captures *organized*
 * industry PAC money — the top corporate/trade PACs that constitute the
 * "money that may sway votes" — not individual-donors-by-employer.
 *
 * Coverage is the top PACs per industry, not the long tail. To add a committee:
 * search FEC.gov (https://www.fec.gov/data/committees/), confirm it is the
 * industry's PAC (committee_type Q/N/O), and add its committee_id with the
 * canonical name as a comment. IDs below were resolved and verified against the
 * live OpenFEC committee API.
 *
 * Pro-Israel PACs are intentionally NOT here — they keep their dedicated list
 * (`pro-israel-pacs.ts`) with its direct/bundled/IE handling.
 */
import type { WatchlistIndustry } from './watchlist-industries'

export const INDUSTRY_PAC_COMMITTEE_IDS: Partial<Record<WatchlistIndustry, string[]>> = {
  defense: [
    'C00303024', // LOCKHEED MARTIN CORPORATION EMPLOYEES' PAC
    'C00142711', // THE BOEING COMPANY PAC
    'C00088591', // EMPLOYEES OF NORTHROP GRUMMAN CORPORATION PAC
    'C00078451', // GENERAL DYNAMICS CORPORATION PAC
    'C00035683', // RAYTHEON / RTX CORPORATION PAC (formerly UTC PAC)
    'C00100321', // L3HARRIS TECHNOLOGIES, INC. PAC
    'C00364851', // HUNTINGTON INGALLS INDUSTRIES CAMBER PAC
    'C00281212', // BAE SYSTEMS INC. PAC
    'C00709816', // BOOZ ALLEN HAMILTON INC. PAC
    'C00215285', // GENERAL ATOMICS PAC
    'C00123612', // TEXTRON INC. PAC
    'C00546234', // LEIDOS INC. PAC
  ],
  pharma: [
    'C00016683', // PFIZER INC. PAC
    'C00097485', // MERCK & CO. EMPLOYEES PAC
    'C00082792', // ELI LILLY AND COMPANY PAC
    'C00536573', // ABBVIE PAC
    'C00251876', // AMGEN INC. PAC
    'C00035675', // BRISTOL-MYERS SQUIBB COMPANY PAC
    'C00396895', // GILEAD SCIENCES INC HEALTHCARE POLICY PAC
    'C00033969', // NOVARTIS CORPORATION PAC
    'C00355677', // BIOTECHNOLOGY INNOVATION ORGANIZATION PAC (BIO PAC)
  ],
  'finance-banking': [
    'C00004275', // AMERICAN BANKERS ASSOCIATION PAC (BANKPAC)
    'C00105981', // INVESTMENT COMPANY INSTITUTE PAC (ICI PAC)
    'C00128512', // JPMORGAN CHASE & CO. PAC
    'C00350744', // THE GOLDMAN SACHS GROUP, INC. PAC
    'C00364778', // BANK OF AMERICA CORPORATION FEDERAL PAC
    'C00034595', // WELLS FARGO AND COMPANY EMPLOYEE PAC
    'C00008474', // CITIGROUP INC. PAC - FEDERAL
    'C00337626', // MORGAN STANLEY PAC
    'C00479246', // BLACKROCK PAC
    'C00410274', // MASTERCARD INTERNATIONAL INC. EMPLOYEE PAC
    'C00365122', // VISA, INC. PAC
    'C00040535', // AMERICAN EXPRESS COMPANY PAC (AXPPAC)
    'C00326595', // CAPITAL ONE FINANCIAL CORP. ASSOC. POLITICAL FUND
    'C00007880', // AMERICA'S CREDIT UNIONS PAC (CUNA)
    'C00431312', // SECURITIES INDUSTRY AND FINANCIAL MARKETS ASSOCIATION PAC (SIFMA)
    'C00032698', // INDEPENDENT COMMUNITY BANKERS OF AMERICA PAC (ICBA PAC)
  ],
  'oil-gas': [
    'C00121368', // EXXON MOBIL CORPORATION PAC
    'C00035006', // CHEVRON EMPLOYEES PAC
    'C00112896', // CONOCOPHILLIPS SPIRIT PAC
    'C00496307', // MARATHON PETROLEUM CORPORATION EMPLOYEES PAC (MPAC)
    'C00109546', // VALERO ENERGY CORPORATION PAC
    'C00083857', // OCCIDENTAL PETROLEUM CORPORATION PAC
    'C00103820', // KOCH INDUSTRIES INC. PAC
    'C00513549', // PHILLIPS 66 PAC
    'C00040394', // THE WILLIAMS COMPANIES, INC. PAC
    'C00438754', // ENERGY TRANSFER PAC
    'C00035691', // HALLIBURTON COMPANY PAC
    'C00354753', // DEVON ENERGY CORPORATION PAC (DEC PAC)
  ],
  tech: [
    'C00428623', // GOOGLE LLC NETPAC
    'C00227546', // MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC (MSVPAC)
    'C00502906', // META PLATFORMS, INC. PAC
    'C00360354', // AMAZON.COM SERVICES LLC SSF (AMAZON PAC)
    'C00248716', // COMCAST CORPORATION & NBCUNIVERSAL PAC
    'C00109017', // AT&T INC. EMPLOYEE FEDERAL PAC
    'C00186288', // VERIZON COMMUNICATIONS, INC. PAC
    'C00125641', // INTEL CORPORATION PAC (IPAC)
    'C00339085', // QUALCOMM INCORPORATED PAC (QPAC)
    'C00323048', // ORACLE AMERICA, INC. PAC
    'C00362707', // CISCO SYSTEMS, INC. FEDERAL PAC
    'C00361758', // T-MOBILE US, INC. PAC (T-PAC)
    'C00426775', // CHARTER COMMUNICATIONS INC. PAC
    'C00010082', // NCTA - THE INTERNET & TELEVISION ASSOCIATION PAC (NCTAPAC)
  ],
  'real-estate': [
    'C00030718', // NATIONAL ASSOCIATION OF REALTORS PAC (RPAC)
    'C00130773', // NATIONAL MULTIFAMILY HOUSING COUNCIL PAC (NMHC PAC)
    'C00004812', // MORTGAGE BANKERS ASSOCIATION PAC (MORPAC)
    'C00000901', // NATIONAL ASSOCIATION OF HOME BUILDERS PAC (BUILDPAC)
    'C00358663', // AMERICAN RESORT DEVELOPMENT ASSOCIATION ROC PAC (ARDA-ROC)
    'C00033779', // THE REAL ESTATE ROUNDTABLE PAC (REALPAC)
  ],
}

// Reverse lookup: committee_id → industry, for classifying a contribution.
export const COMMITTEE_ID_TO_INDUSTRY: Record<string, WatchlistIndustry> = Object.entries(
  INDUSTRY_PAC_COMMITTEE_IDS,
).reduce((acc, [industry, ids]) => {
  for (const id of ids ?? []) acc[id] = industry as WatchlistIndustry
  return acc
}, {} as Record<string, WatchlistIndustry>)
