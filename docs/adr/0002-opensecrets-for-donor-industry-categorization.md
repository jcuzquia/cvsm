# ADR 0002 — OpenSecrets bulk data for donor industry categorization

**Status**: Accepted

## Context
OpenFEC API returns raw contribution records with contributor names, employer strings, and committee type codes. These do not map cleanly to readable industry categories (e.g., "Pharmaceuticals", "Defense"). Industry categorization requires a secondary mapping layer.

## Decision
Use OpenSecrets bulk data files (CC-licensed) as the authoritative source for mapping FEC contribution records to industry categories. Import their industry/sector codes into Postgres and join against FEC data. Attribution required on every Funding Sources view: "Data provided by OpenSecrets.org."

## Consequences
- Industry categorization is immediately accurate for thousands of employer names OpenSecrets has already resolved — no custom NLP or fuzzy matching needed.
- Attribution requirement is non-negotiable — must appear on every Funding Sources display.
- Bulk data must be re-imported when OpenSecrets publishes updated mappings (typically per election cycle).
- Alternatives rejected: building a custom employer-to-industry matcher (brittle, expensive), using FEC committee type codes alone (misses individual/corporate contributions).
