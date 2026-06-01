# ADR 0001 — TanStack Start + Nitro over separate Express backend

**Status**: Accepted

## Context
The plan called for a Node.js/Express backend alongside a TanStack Router frontend. The scaffold that was generated uses TanStack Start (full-stack) with Nitro as the server adapter — a different model where server logic lives in `createServerFn` and file-based API routes, co-located with the frontend.

## Decision
Keep TanStack Start + Nitro. Do not introduce a separate Express server.

## Consequences
- Server functions are type-safe end-to-end; no manual fetch/CORS wiring needed.
- Deployment is a single artifact (`dist/server/index.mjs`) not two processes.
- Cron/background jobs (data sync) must be handled within the Nitro lifecycle or externally — not as a long-running Express process.
- All "backend" code lives in `src/routes/api/` (API routes) or `createServerFn` calls co-located with route files.
