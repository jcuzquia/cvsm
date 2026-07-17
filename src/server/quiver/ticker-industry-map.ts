/**
 * Curated `ticker → watchlist-industry` table — the precision-first source of
 * truth decided in wayfinder #4 (see docs/research/ticker-industry-mapping.md).
 *
 * Why curated and not SIC/GICS keyword matching: the flag is a public
 * conflict-of-interest accusation, and keyword mapping scored 45% on real data
 * with systematic misses in the two largest buckets (tech, finance) and a
 * false-positive putting a health *insurer* into pharma. A missed flag is safer
 * than a wrong one, so an unmapped ticker stays `null` (unflaggable, uncharted).
 *
 * Scope of each bucket (the boundaries that keep this precise):
 *  - `tech`      — big tech, semiconductors, software, internet, and telecom /
 *                  media (Comm. Services), matching the project's existing
 *                  "tech" intent which folds telecom in.
 *  - `pharma`    — drug makers, biotech, and medical-device makers (the
 *                  OpenSecrets "Pharma/Health Products" donor bucket). NOT
 *                  health insurers, hospital operators, or pharmacies — that
 *                  distinction is the UNH false-positive lesson.
 *  - `oil-gas`   — integrated majors, E&P, oilfield services, midstream. NOT
 *                  electric utilities.
 *  - `finance-banking` — banks, payments, brokers, asset managers, exchanges,
 *                  and insurers (our watchlist has no separate insurance bucket).
 *  - `defense`   — aerospace & defense primes and major contractors.
 *  - `real-estate` — REITs and real-estate operators/marketplaces.
 *
 * `pro-israel-pacs` is a donor category, not a company sector — no ticker maps
 * to it. Deliberately diversified holdings (BRK.B, GE) are left unmapped: too
 * broad to pin to one industry without risking a wrong accusation.
 *
 * This is a hand-maintained list, not exhaustive — it targets the fat head of
 * member trading (mega-caps) plus the industry-obvious names. Extend as needed.
 */
import type { WatchlistIndustry } from '#/lib/watchlist-industries'

export const TICKER_INDUSTRY: Record<string, WatchlistIndustry> = {
  // ---- tech (incl. semis, software, internet, telecom/media) ----
  AAPL: 'tech', MSFT: 'tech', NVDA: 'tech', AVGO: 'tech', ORCL: 'tech',
  CRM: 'tech', ADBE: 'tech', AMD: 'tech', INTC: 'tech', QCOM: 'tech',
  TXN: 'tech', IBM: 'tech', CSCO: 'tech', ACN: 'tech', NOW: 'tech',
  INTU: 'tech', AMAT: 'tech', MU: 'tech', LRCX: 'tech', KLAC: 'tech',
  ADI: 'tech', SNPS: 'tech', CDNS: 'tech', NXPI: 'tech', MCHP: 'tech',
  ON: 'tech', MRVL: 'tech', TSM: 'tech', ASML: 'tech', ARM: 'tech',
  PLTR: 'tech', PANW: 'tech', CRWD: 'tech', SNOW: 'tech', FTNT: 'tech',
  DDOG: 'tech', ZS: 'tech', NET: 'tech', DELL: 'tech', HPQ: 'tech',
  HPE: 'tech', WDC: 'tech', STX: 'tech', ANET: 'tech', SMCI: 'tech',
  WDAY: 'tech', TEAM: 'tech', ADSK: 'tech', ROP: 'tech', APH: 'tech',
  GOOG: 'tech', GOOGL: 'tech', META: 'tech', FB: 'tech', NFLX: 'tech',
  DIS: 'tech', CMCSA: 'tech', T: 'tech', VZ: 'tech', TMUS: 'tech',
  AMZN: 'tech', UBER: 'tech', ABNB: 'tech', BKNG: 'tech', SHOP: 'tech',
  SNAP: 'tech', PINS: 'tech', SPOT: 'tech', ROKU: 'tech', RBLX: 'tech',
  DASH: 'tech', TTD: 'tech', WBD: 'tech', PARA: 'tech', EA: 'tech',
  TTWO: 'tech', DBX: 'tech', ZM: 'tech', DOCU: 'tech', OKTA: 'tech',

  // ---- pharma (drugs, biotech, medical devices — NOT insurers/providers) ----
  JNJ: 'pharma', PFE: 'pharma', MRK: 'pharma', ABBV: 'pharma', LLY: 'pharma',
  BMY: 'pharma', AMGN: 'pharma', GILD: 'pharma', BIIB: 'pharma', REGN: 'pharma',
  VRTX: 'pharma', MRNA: 'pharma', ZTS: 'pharma', BNTX: 'pharma', NVO: 'pharma',
  AZN: 'pharma', GSK: 'pharma', NVS: 'pharma', SNY: 'pharma', VTRS: 'pharma',
  MDT: 'pharma', ABT: 'pharma', SYK: 'pharma', BSX: 'pharma', ISRG: 'pharma',
  BDX: 'pharma', EW: 'pharma', DXCM: 'pharma', ZBH: 'pharma', BAX: 'pharma',
  TMO: 'pharma', DHR: 'pharma', A: 'pharma', IDXX: 'pharma', RMD: 'pharma',
  ILMN: 'pharma', IQV: 'pharma', MTD: 'pharma', WAT: 'pharma', HOLX: 'pharma',

  // ---- oil-gas (majors, E&P, services, midstream — NOT utilities) ----
  XOM: 'oil-gas', CVX: 'oil-gas', COP: 'oil-gas', EOG: 'oil-gas', SLB: 'oil-gas',
  PSX: 'oil-gas', MPC: 'oil-gas', VLO: 'oil-gas', OXY: 'oil-gas', PXD: 'oil-gas',
  HAL: 'oil-gas', BKR: 'oil-gas', DVN: 'oil-gas', HES: 'oil-gas', WMB: 'oil-gas',
  KMI: 'oil-gas', OKE: 'oil-gas', FANG: 'oil-gas', MRO: 'oil-gas', APA: 'oil-gas',
  CTRA: 'oil-gas', TRGP: 'oil-gas', LNG: 'oil-gas', ET: 'oil-gas', EPD: 'oil-gas',
  MPLX: 'oil-gas', WES: 'oil-gas', CVE: 'oil-gas', SU: 'oil-gas', TRP: 'oil-gas',

  // ---- finance-banking (banks, payments, brokers, asset mgmt, insurers) ----
  JPM: 'finance-banking', BAC: 'finance-banking', WFC: 'finance-banking',
  C: 'finance-banking', GS: 'finance-banking', MS: 'finance-banking',
  USB: 'finance-banking', PNC: 'finance-banking', TFC: 'finance-banking',
  COF: 'finance-banking', SCHW: 'finance-banking', BLK: 'finance-banking',
  BX: 'finance-banking', KKR: 'finance-banking', APO: 'finance-banking',
  AXP: 'finance-banking', V: 'finance-banking', MA: 'finance-banking',
  PYPL: 'finance-banking', FIS: 'finance-banking', FI: 'finance-banking',
  FISV: 'finance-banking', GPN: 'finance-banking', SQ: 'finance-banking',
  XYZ: 'finance-banking', COIN: 'finance-banking', SOFI: 'finance-banking',
  ALLY: 'finance-banking', DFS: 'finance-banking', SYF: 'finance-banking',
  BK: 'finance-banking', STT: 'finance-banking', TROW: 'finance-banking',
  AMP: 'finance-banking', MET: 'finance-banking', PRU: 'finance-banking',
  AIG: 'finance-banking', ALL: 'finance-banking', TRV: 'finance-banking',
  CB: 'finance-banking', PGR: 'finance-banking', MMC: 'finance-banking',
  AON: 'finance-banking', ICE: 'finance-banking', CME: 'finance-banking',
  SPGI: 'finance-banking', MCO: 'finance-banking', MSCI: 'finance-banking',
  NDAQ: 'finance-banking', HOOD: 'finance-banking', HIG: 'finance-banking',
  MTB: 'finance-banking', FITB: 'finance-banking', HBAN: 'finance-banking',
  RF: 'finance-banking', KEY: 'finance-banking', CFG: 'finance-banking',

  // ---- defense (aerospace & defense primes + major contractors) ----
  LMT: 'defense', RTX: 'defense', NOC: 'defense', GD: 'defense', BA: 'defense',
  LHX: 'defense', HII: 'defense', LDOS: 'defense', TDG: 'defense', HWM: 'defense',
  TXT: 'defense', CW: 'defense', KTOS: 'defense', BAH: 'defense', SAIC: 'defense',
  AXON: 'defense', HEI: 'defense',

  // ---- real-estate (REITs + real estate) ----
  AMT: 'real-estate', PLD: 'real-estate', CCI: 'real-estate', EQIX: 'real-estate',
  PSA: 'real-estate', O: 'real-estate', SPG: 'real-estate', WELL: 'real-estate',
  DLR: 'real-estate', VICI: 'real-estate', SBAC: 'real-estate', EXR: 'real-estate',
  AVB: 'real-estate', EQR: 'real-estate', INVH: 'real-estate', VTR: 'real-estate',
  ARE: 'real-estate', MAA: 'real-estate', ESS: 'real-estate', KIM: 'real-estate',
  UDR: 'real-estate', HST: 'real-estate', BXP: 'real-estate', CBRE: 'real-estate',
  Z: 'real-estate', ZG: 'real-estate', OPEN: 'real-estate', CPT: 'real-estate',
  DOC: 'real-estate', WY: 'real-estate',
}

/**
 * Look up the curated watchlist industry for a ticker. Case-insensitive and
 * tolerant of class-share suffixes (e.g. `BRK.B` → `BRK`). Returns `null` for
 * any ticker not in the curated table — the safe default (unflaggable).
 */
export function lookupWatchlistIndustry(ticker: string | null | undefined): WatchlistIndustry | null {
  if (!ticker) return null
  const upper = ticker.trim().toUpperCase()
  return TICKER_INDUSTRY[upper] ?? TICKER_INDUSTRY[upper.split('.')[0]] ?? null
}
