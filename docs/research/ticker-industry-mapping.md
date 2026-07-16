# Ticker → watchlist-industry mapping — approach decision

Research asset for [Decide ticker to watchlist-industry mapping approach](https://github.com/jcuzquia/cvsm/issues/4). Tested against **real member-traded tickers** (top of the 43,578 real-equity trades in Quiver's bulk feed) and **real SIC descriptions from SEC EDGAR** (2026-07-16).

## Two blocking realities found

1. **The `MASSIVE_API_KEY` is invalid.** `api.massive.com` and `api.polygon.io` both return `401 "Unknown API Key"` (confirming Massive = Polygon rebranded — same backend). The scaffolded `fetchTickerSector` cannot run today. → input to [Design the trades sync and staleness path](https://github.com/jcuzquia/cvsm/issues/5).
2. **Even with a working key, SIC-keyword mapping is inadequate.** SIC describes a company's *primary line of business* in mid-20th-century categories that don't line up with our 7 watchlist buckets.

## Evidence — `gics-mapping.ts` keyword logic on real SIC descriptions

22 of the most-traded tickers, real SIC from EDGAR:

| Result | Tickers |
|---|---|
| ✅ Correct | AAPL/MSFT/NVDA→tech · JPM→finance · JNJ→pharma · XOM→oil-gas · BA/LMT/RTX→defense |
| ❌ **Missed (false negative)** | **AT&T, Verizon** ("Telephone Communications" — keyword is "telecom", not "telephone") · **Visa, Mastercard, PayPal** ("Business Services") · **Goldman Sachs** ("Security Brokers" — keyword is "securities") · **Amazon** ("Retail-Catalog") · Disney, Home Depot, Starbucks, Netflix |
| ⚠️ **Mis-bucketed (false positive)** | **UnitedHealth → pharma** (it's a health *insurer*; "Hospital & Medical Service Plans" hits the pharma keywords) |

**Overall: 45% mapped**, and the misses cluster in the two *largest, most-traded* buckets — **tech** (telecom, e-commerce, payments all miss) and **finance** (payments, brokers miss). The precise buckets (defense, pharma, oil-gas) map cleanly; tech/finance/real-estate are where SIC fails.

Why this matters for *this* feature: the flag is a public **conflict-of-interest accusation**. A false negative silently drops a real conflict (member takes telecom money, trades AT&T, no flag); a false positive makes a wrong accusation (UNH trade flagged as pharma). Neither is acceptable at 55% error on the head of the distribution.

## Decision — curated table, precision over recall

1. **Primary source: a curated `ticker → watchlist-industry` seed table.** The mappable universe is small and slow-changing — the companies unambiguously in the 6 flaggable buckets (defense primes, big pharma, oil majors, banks/payments, big tech/telecom, REITs) number in the low hundreds, and member trades concentrate hard in mega-caps (top 60 tickers = 25% of all equity trades; the head is very fat). A curated list of the ~150–250 most-traded + industry-obvious tickers covers most trade volume at high precision.
2. **Optional fallback: SIC-keyword only for the buckets it's reliable on** (defense, pharma, oil-gas). Do **not** trust it for tech / finance / real-estate. Simplest acceptable variant: curated-only, no SIC at all.
3. **Default: `watchlistIndustry = null` → unflaggable.** A ticker we can't confidently map does not flag. A missed flag is safer than a false accusation.
4. **Consequence:** curated-first **removes the hard dependency on the (currently broken) Massive/Polygon key** for v1 — SIC becomes a nice-to-have, not a blocker.

The `TickerSector` cache and `TickerType` pre-filter (only `ST`/`Stock` reach the mapper — see the Quiver research) still apply; only the *source of truth* changes from "SIC keyword" to "curated table, SIC fallback." No schema change. Curating the actual list is a build-time task, out of this planning map's scope; this ticket fixes the **approach**.
