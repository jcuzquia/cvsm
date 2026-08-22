# Self-hosted auth library for Civic Lens

Research asset for [Choose the self-hosted auth library](https://github.com/jcuzquia/cvsm/issues/11), a ticket on the [Authentication and account gating](https://github.com/jcuzquia/cvsm/issues/10) map. Dated 2026-08-18.

Findings are split by provenance: **[local]** means verified against this checkout's `node_modules` and config; **[docs]** means taken from the vendor's documentation and not yet run against our stack.

## Headline

**Better Auth.** It is the only candidate that clears all five constraints without us writing the gaps ourselves, and the one place our stack is unusual — Prisma 7 with a custom client output and a driver adapter — is *the exact configuration Better Auth's Prisma adapter page uses as its worked example.*

The runners-up don't lose on taste. Auth.js loses on a structural mismatch with password auth, and Lucia is no longer a library.

## The constraints, scored

| Constraint | Better Auth | Auth.js | Hand-rolled |
|---|---|---|---|
| Mounts on TanStack Start (not Next.js) | ✅ documented, exact shape type-checks here | ⚠️ generic adapter, community glue | ✅ by definition |
| Session readable in `beforeLoad` + `createServerFn` | ✅ `auth.api.getSession({ headers })` | ⚠️ possible, undocumented for Start | ✅ |
| Prisma 7 / custom output / `PrismaPg` | ✅ documented for our exact path | ⚠️ `@auth/prisma-adapter`, Prisma 7 unclear | ✅ |
| Email+password **with** verification and reset | ✅ first-class | ❌ **structural gap** — see below | ⚠️ ours to build |
| Google OAuth | ✅ built-in provider | ✅ 80+ providers | ❌ ours to build (Arctic) |
| Role field for the later roles ticket | ✅ admin plugin adds `role` to user | ⚠️ manual on the adapter's user model | ✅ |

### 1. Mounting on TanStack Start — verified, not assumed

Better Auth documents a single catch-all server route **[docs]**:

```ts
// src/routes/api/auth/$.ts
export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: async ({ request }) => await auth.handler(request),
      POST: async ({ request }) => await auth.handler(request),
    },
  },
})
```

That shape is not aspirational for us — the installed router types declare it **[local]**. `@tanstack/start-client-core/dist/esm/serverRoute.d.ts:5` augments the route options with `server?: RouteServerOptions`, and line 21 types `handlers?` as `Partial<Record<RouteMethod, RouteMethodHandlerFn<…>>>`. So the documented integration compiles against the `@tanstack/react-start` **1.168.18** we actually have, with no version bump.

Worth knowing: **the app has no server routes today** **[local]**. `src/routes/` is `__root.tsx`, `about.tsx`, `index.tsx`, and `member/$bioguideId.tsx` — everything server-side goes through `createServerFn`. `src/routes/api/auth/$.ts` would be the first server route in the codebase, so the build config for it is unexercised. Cheap to smoke-test, but it *is* untested ground.

### 2. Session on the server — the mechanism the gate depends on

```ts
import { getRequestHeaders } from '@tanstack/react-start/server'
export const getSession = createServerFn({ method: 'GET' }).handler(async () =>
  auth.api.getSession({ headers: getRequestHeaders() }),
)
```

`auth.api.getSession` is a plain server-side call taking request headers **[docs]** — not a React hook — so it works identically in a `createServerFn` handler and in a route's `beforeLoad` during SSR. This was the disqualifying test in the ticket, and Better Auth passes it directly.

Sessions are **database-backed by default** **[docs]**: a `session` table keyed by an opaque `session_token` cookie, with `expiresIn` (default 7d), `updateAge` (default 1d), and an optional `cookieCache` that trades a signed short-lived cookie for fewer DB round-trips. Stateless signed-cookie mode exists but only kicks in when no database is configured — not our case. This matters for the map's self-hosted constraint: sessions live in *our* Postgres, revocable by us.

React projects also need the `tanstackStartCookies()` plugin so `signInEmail` / `signUpEmail` can set cookies through Start's response pipeline **[docs]**.

### 3. Prisma 7 — where our stack is unusual, and why it's fine

Our configuration **[local]**:

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}
```

with the client built in [src/db.ts](src/db.ts) as `new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })`, on `prisma` / `@prisma/client` / `@prisma/adapter-pg` all at **7.8.0**.

Better Auth's Prisma adapter page addresses this configuration by name **[docs]**: *"Starting from Prisma 7, the `output` path field is required. If you have configured a custom output path in your `schema.prisma` file (e.g. `output = \"../src/generated/prisma\"`), make sure to import the Prisma client from that location instead of `@prisma/client`."* Their example path is character-for-character ours. The adapter takes an **already-instantiated** client — `prismaAdapter(prisma, { provider: 'postgresql' })` — so it inherits our `PrismaPg` driver adapter rather than opening its own connection.

Incidental but pleasant **[local]**: `better-auth@1.7.1` depends on `zod ^4.3.6`, and this repo already pins `zod ^4.3.6`. No duplicate-zod hazard.

### 4. Email + password — the constraint that decides the race

The map settled on verification-required plus password reset. Better Auth ships all of it **[docs]**: `signUp.email` / `signIn.email`, a `requireEmailVerification` flag that gates login until the address is confirmed, `requestPasswordReset` / `resetPassword`, `changePassword`, **scrypt** hashing by default, and two callbacks — `sendVerificationEmail` and `sendResetPassword` — that are the only seam the email-provider ticket has to fill.

It also answers a fog item outright: `revokeSessionsOnPasswordReset` **[docs]**.

### 5. Roles — the schema question the next ticket inherits

The **admin plugin** adds a `role` string field to the user table, defaulting to `user`, with `admin` as the second built-in **[docs]**. Custom roles come from `createAccessControl()` + `ac.newRole()`, roles are assigned via a `setRole()` endpoint, a user may hold several as a comma-separated string, and the plugin adds `impersonatedBy` to the session table.

This does **not** decide [the role ticket](https://github.com/jcuzquia/cvsm/issues/14) — it constrains it. The plugin's shape is a string field, not an enum, and "superuser" is not a built-in, so it would be a custom role over the plugin's access-control primitives. Whether to adopt the plugin at all or just declare a plain `role` field ourselves is exactly the decision that ticket now has enough ground to make.

## Why the runners-up are out

**Auth.js** fails on a structural mismatch, not on polish. Its own Credentials documentation opens by arguing against password auth — *"the industry has come a long way since usernames and passwords"* — and then states the operative limitation: *"By default, the Credentials provider does not persist data in the database. However, you can still create and save any data in your database, you just have to provide the necessary logic"* **[docs]**. Password hashing, email verification, and password reset are all ours to write; Auth.js's built-in email support is magic-link, which the map ruled out. Its TanStack Start story is also thinner — a generic framework adapter plus a community package (`start-authjs`), against Better Auth's documented first-party page. Choosing Auth.js means adopting a large dependency and *still* hand-rolling the half of auth the map actually cares about.

**Lucia** is not a candidate: deprecated in March 2025 and deliberately converted into a learning resource — a single-file reference implementation you copy, not a package you install. Its adapters were retired at the end of 2024. It remains the best *reading* if we ever hand-roll, and nothing more.

**Hand-rolled (Arctic + our own sessions)** is genuinely viable and Lucia's docs make it tractable, but it puts scrypt parameters, token expiry, OAuth state/PKCE, and reset-token single-use squarely on us for an app whose actual subject is congressional money. Better Auth gives all of that with the same "it's our Postgres" property, which was the real motivation behind the self-hosted constraint — not writing the primitives.

**Clerk / WorkOS** were ruled out at charting (managed SaaS). Noted only because TanStack's own auth guide lists them first, which can read as an endorsement; the same guide also lists Better Auth and explicitly blesses rolling your own.

## Project health

**[local]**, via npm registry on 2026-08-18: `better-auth@1.7.1`, last modified **the same day**. Weekly downloads: **better-auth 4.68M**, next-auth 5.06M, @auth/core 3.64M. Better Auth is at rough parity with the incumbent — this is not an early-adopter bet.

## Implementation hazards to carry into the spec

These are real and specific to *our* config. None are blockers; all are things a build agent will otherwise hit blind.

1. **The CLI's Prisma 7 output was broken and is fixed.** `npx auth@latest generate` emitted a v6-shaped schema (`prisma-client-js`, `url` inside the datasource block) — [issue #6277](https://github.com/better-auth/better-auth/issues/6277), closed by PR #6459. Related: [#6112](https://github.com/better-auth/better-auth/issues/6112), and [#2207](https://github.com/better-auth/better-auth/issues/2207) for custom output paths breaking generate. **Verify the generated block before accepting it** — our `prisma/schema.prisma` datasource is deliberately bare (no `url`; connection comes from `prisma.config.ts` + the adapter), and a regression here would silently rewrite that.
2. **`migrate` is not available for Prisma.** Better Auth's `migrate` only serves its built-in Kysely adapter **[docs]**. Our flow is: `auth generate` writes models into `prisma/schema.prisma`, then our existing `npm run db:migrate` applies them.
3. **Generate writes into our existing schema file.** The docs say the Prisma output "will be saved in `prisma/schema.prisma`" without stating append-vs-overwrite **[docs]**. That file holds twelve models we care about. Commit before running it.
4. **P1010 "User was denied access" at runtime** is reported with Prisma 7 + `@prisma/adapter-pg` + Better Auth ([discussion #6529](https://github.com/better-auth/better-auth/discussions/6529)) and resolves as a config problem, the usual cause being that **Prisma 7 no longer auto-loads `.env`**. We are already immune by habit **[local]**: every db script in `package.json` runs under `dotenv -e .env.local --`. Any new auth-related script must keep that prefix.
5. **CLI command name drift.** Current docs say `npx auth@latest generate`; older material says `npx @better-auth/cli generate`. Confirm against the installed version at implementation time.

## What this settles downstream

- **[Register the Google OAuth client](https://github.com/jcuzquia/cvsm/issues/15)** is unblocked by this answer. The redirect URI it needs is derived from the catch-all mount: with the route at `src/routes/api/auth/$.ts`, the base path is `/api/auth`, so the Google callback is **`http://localhost:3000/api/auth/callback/google`**. Confirm against the installed version before registering — Google rejects any mismatch.
- **[Decide how a role is represented](https://github.com/jcuzquia/cvsm/issues/14)** now has its ground: schema is **ours** (models land in `prisma/schema.prisma`, applied by our own migrations), and the library's own answer is a string `role` field via the admin plugin. The open question is adopt-the-plugin vs. plain field, and how superuser fits.
- **Session policy** graduates out of fog into the spec: the knobs are `expiresIn`, `updateAge`, `freshAge`, `cookieCache`, `revokeSessionsOnPasswordReset`.
- **[The email provider ticket](https://github.com/jcuzquia/cvsm/issues/12)** has a precise seam to fill: two callbacks, `sendVerificationEmail` and `sendResetPassword`.

## Sources

- [Better Auth — TanStack Start integration](https://better-auth.com/docs/integrations/tanstack)
- [Better Auth — Prisma adapter](https://www.better-auth.com/docs/adapters/prisma)
- [Better Auth — Email & password](https://better-auth.com/docs/authentication/email-password)
- [Better Auth — Session management](https://better-auth.com/docs/concepts/session-management)
- [Better Auth — Admin plugin](https://better-auth.com/docs/plugins/admin)
- [Better Auth — CLI](https://better-auth.com/docs/concepts/cli)
- [Auth.js — Credentials provider](https://authjs.dev/getting-started/authentication/credentials)
- [TanStack Start — Authentication guide](https://tanstack.com/start/latest/docs/framework/react/guide/authentication)
- [Lucia Auth](https://lucia-auth.com/) (deprecated March 2025)
- Better Auth issues [#6277](https://github.com/better-auth/better-auth/issues/6277), [#6112](https://github.com/better-auth/better-auth/issues/6112), [#2207](https://github.com/better-auth/better-auth/issues/2207), discussion [#6529](https://github.com/better-auth/better-auth/discussions/6529)
