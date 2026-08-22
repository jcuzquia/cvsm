# Transactional email provider for Civic Lens

Research asset for [Choose the transactional email provider](https://github.com/jcuzquia/cvsm/issues/12), a ticket on the [Authentication and account gating](https://github.com/jcuzquia/cvsm/issues/10) map. Dated 2026-08-19.

**[local]** = verified against this machine or checkout. **[docs]** = from the vendor's own documentation. **[secondary]** = third-party reporting, not yet confirmed at the source.

## Headline

**The ticket asked which provider. The honest answer is that at localhost-only the provider barely matters — and picking one now would be provisioning we don't need.**

Every real provider gates arbitrary-recipient sending behind something we can't satisfy from localhost: Resend needs a **verified domain** (we own none), Postmark needs **account approval**, SES needs a **written production-access request**. There is no path where a build agent runs `npm run dev`, signs up as three throwaway test users, and watches three verification emails land.

So: **Mailpit for the development loop, Resend as the named provider for real sends** — and, the finding that makes this cheap, **Resend speaks SMTP**, so both are the same nodemailer transport pointed at a different host. The provider swap is env vars, not a code branch. No provider account is needed to build or test the auth flows, which also means this ticket creates **no human-provisioning blocker** for the rest of the map.

## The gate every provider puts in front of us

| | Free tier | What blocks arbitrary recipients | Time to clear |
|---|---|---|---|
| **Resend** | 3,000/mo, **100/day**, 1 domain **[docs]** | Until a domain is verified, you may send **only from `onboarding@resend.dev`, only to your signup address** **[secondary]** | Own a domain + DNS (SPF/DKIM) |
| **Postmark** | 100/mo **[secondary]** | Account is **pending approval**; until then you may only send to addresses/domains you've verified **[secondary]** | **< 24h on weekdays** — no domain required |
| **AWS SES** | 200/day in sandbox **[secondary]** | Sandbox: **verified recipients only**, 200/day, 1/sec **[secondary]** | Production request, ~1,000-word use case, ~24h |
| **Gmail SMTP** | — | App password + 2FA; not transactional infrastructure, rate-limited, poor deliverability, ties sending to a personal account | n/a |

The interesting asymmetry: **Postmark is the only one that reaches a stranger's inbox without owning a domain**, because a Sender Signature verifies a *single email address* rather than a domain **[secondary]**. Resend has no equivalent — the domain is mandatory.

That matters less than it looks. The site will need a domain the moment it deploys, and production is explicitly out of scope for this map. So the domain requirement is deferred cost, not a real one. Postmark stays on file as the fallback for one specific scenario: needing to reach real users *before* we own a domain.

## Why this doesn't become a provisioning ticket

Resend's restriction — you can only mail your own signup address until a domain is verified — is not a limitation for us. **It is exactly the smoke test.** The one real send this map needs is "prove a verification email leaves the app and arrives," to the developer's own inbox. Resend's free tier does that on day one with no domain.

Everything else — signing up as three test users, clicking three verify links, exercising reset-token expiry — runs against Mailpit, where mail is captured locally and read in a browser. Faster than real email, works offline, and no inbox to clean up.

## The finding that makes the swap trivial

**Resend supports SMTP** **[docs]**: host `smtp.resend.com`, ports 25/465/587/2465/2587, username the literal string `resend`, password your API key, and *"the rate limit is the same as the API."*

So one `nodemailer` transport serves both environments, differing only in env vars:

| | Host | Port | User | Pass |
|---|---|---|---|---|
| dev | `localhost` | `1025` | — | — |
| real send | `smtp.resend.com` | `587` | `resend` | `re_…` |

No provider SDK, no `if (isDev)` branch in the mailer, and swapping to Postmark or SES later is the same three env vars. The tradeoff worth naming: Resend gives **no SMTP server logs** for debugging **[docs]**, though sends still appear in its dashboard. If we ever need to debug a delivery failure rather than a send failure, that's when the HTTP SDK earns its place.

## Local capture: Mailpit

Mailpit is the maintained successor to the abandoned MailHog — SMTP on `1025`, web UI on `8025`, MailHog-compatible API **[secondary]**.

**Both install routes are already available on this machine [local]:** Homebrew 4.4.20 (`mailpit` 1.30.7 is in the formula index) and Docker 27.4.0. Homebrew is the lighter instruction on macOS; Docker is the reproducible one if this ever needs to run in CI.

Rejected alternative: **Ethereal** (Nodemailer's throwaway SMTP, zero install) — genuinely zero-setup, but it's a *cloud* service, so it fails offline and puts real verification tokens on someone else's server. For a local dev loop with no upside over Mailpit, that's a needless dependency.

## Sketch of what lands in the app

One module behind Better Auth's two callbacks — the only seam [#11](https://github.com/jcuzquia/cvsm/issues/11) left for this ticket to fill:

```ts
// src/server/email/send.ts
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST!,       // localhost | smtp.resend.com
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,                      // STARTTLS on 587; Mailpit is plaintext
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS! }
    : undefined,                      // Mailpit needs none
})
```

wired as:

```ts
emailVerification: { sendVerificationEmail: ({ user, url }) => sendEmail(...) },
emailAndPassword: { sendResetPassword:      ({ user, url }) => sendEmail(...) },
```

**New env vars** for `.env.example` (values blank), alongside the existing `CONGRESS_API_KEY` / `OPENFEC_API_KEY` / `QUIVER_API_KEY` / `MASSIVE_API_KEY`:

```
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=
```

**New dependency:** `nodemailer` (9.0.5 **[local]**) — the only one this adds.

**A caution for the spec.** Every db script in `package.json` runs under `dotenv -e .env.local --`, and Prisma 7 no longer auto-loads `.env` **[local]**. Whatever loads `SMTP_*` at runtime must be as deliberate — a silently-undefined `SMTP_HOST` fails as a connection refused to `localhost:587`, which reads like a Mailpit problem rather than a config one.

## What's deliberately left open

**Email templates.** Better Auth hands the callback a `url` and a `token`; what the message actually *says* is unspecified. Plain-text strings inline are fine for v1 and let the spec stay small; React Email is the usual pairing with Resend if these ever need to look designed. Not settled here because nothing downstream blocks on it — but the [prototype ticket](https://github.com/jcuzquia/cvsm/issues/13) is designing the "check your email" screen, and the email should probably not read worse than the screen that promises it.

## Sources

- [Resend — Pricing](https://resend.com/pricing) (free tier confirmed at source)
- [Resend — Send with SMTP](https://resend.com/docs/send-with-smtp)
- [Postmark — How does the account approval process work?](https://postmarkapp.com/support/article/1084-how-does-the-account-approval-process-work)
- [Postmark — Managing sender signatures](https://postmarkapp.com/developer/user-guide/managing-your-account/managing-sender-signatures)
- [AWS — Request production access (moving out of the SES sandbox)](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)
- [Mailpit](https://mailpit.axllent.org/) · [MailHog vs Mailpit vs MailCatcher vs Maildev](https://sendpigeon.dev/blog/mailhog-vs-mailpit-vs-mailcatcher-vs-maildev)
- [Better Auth — Email & password](https://better-auth.com/docs/authentication/email-password)
