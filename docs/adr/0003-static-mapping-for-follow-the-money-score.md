# ADR 0003 — Static policy area mapping for Follow the Money Score (not LLM)

**Status**: Accepted — partially amended by [ADR 0005](0005-directional-money-vote-alignment-signal.md) (the static mapping still decides industry *relevance*; an LLM layer was later added on top to decide bill *direction*)

## Context
The Follow the Money Score requires mapping each vote to a donor industry to measure alignment. Two viable approaches existed: (1) use an LLM to classify each bill's relevance to donor industries at sync time, or (2) maintain a static mapping from Congress.gov's ~32 policy area labels to the 7 Watchlist Industries.

## Decision
Use a static mapping table (Congress.gov policy area → Watchlist Industry). The score is fully deterministic — given the same votes and donations, it always produces the same number.

## Consequences
- The methodology tooltip can display the exact mapping table in plain English — fully auditable by any voter.
- Score is reproducible and does not drift between regenerations.
- LLM classification would have been more nuanced for edge cases (e.g., a defense bill with tech contractor implications) but would make the score non-deterministic and hard to explain.
- The data philosophy of this project ("present patterns neutrally, let the user draw conclusions") requires that the score methodology be fully transparent — a static mapping satisfies this; an LLM does not.
- Recency weighting uses election cycle steps: current cycle = 1.0, previous cycle = 0.5, older = excluded.
