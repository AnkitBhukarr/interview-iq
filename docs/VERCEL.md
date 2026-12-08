# Vercel: website and API in one project (free practice demo)

Import the repository with its root directory unchanged. `vercel.json`:

- installs `client` and `server` (dev dependencies included, install scripts skipped);
- builds the website to `client/dist` and the API to `server/dist`;
- serves the API as one Vercel Function, `api/index.js` → `server/src/serverless.ts`, the same Express app as
  the long-running server. `/api/*` and `/.well-known/did.json` are rewritten to it; everything else falls back
  to the single-page app;
- runs a daily cron (`/api/internal/drain`) as a safety net for account deletions.

The function always runs in production mode (exact HTTPS origin, Secure cookies, TLS-only deletion ledger).
Root `package.json` exists only so `api/index.js` is an ES module and to pin Node 24.

## Background work without a worker loop

A function does not stay running, so `startInterviewWorker()` is not used here. Instead, after every response the
function drains queued work (answer processing, score challenges, account deletions) with `waitUntil`, for up to
60 s per instance. Jobs are claimed with leases, so parallel instances never process the same job twice. The browser
polls an interview while an answer is processed, and each poll triggers another drain. Deletions are swept at most
every 30 s per instance and by the daily cron.

## Settings (Vercel → Project → Settings → Environment Variables, Production)

| Name | Value |
| --- | --- |
| `MONGODB_URI` | Atlas `mongodb+srv://…/interviewiq_demo?retryWrites=true&w=majority` for a user with `readWrite@interviewiq_demo` |
| `DELETION_LEDGER_MONGODB_URI` | Atlas `mongodb+srv://…/interviewiq_demo_ledger?…` for a user with only the custom role `interviewiqReceiptInsert` (INSERT on `interviewiq_demo_ledger.receipts`) |
| `JWT_SECRET` | random, at least 32 characters (sensitive) |
| `CRON_SECRET` | random, at least 32 characters (sensitive); Vercel sends it to the cron path |
| `CLIENT_ORIGIN` | `https://interview-iq-woad-eight.vercel.app` (exact production origin) |
| `BASIC_DEMO` | `true` (shows the demo notice) |
| `AI_PROVIDER` | `practice` (no hosted AI yet) |
| `EMAIL_DELIVERY_ENABLED` | `false` |
| `TRUST_PROXY_HOPS` | `1` |
| `SERVE_CLIENT` | `false` |

Atlas network access must allow `0.0.0.0/0`, because Vercel Functions have no fixed outbound IP addresses on the
free plan. Protection then rests on the generated database passwords, least-privilege users and TLS. Settings
apply to the next deployment: redeploy after changing them.

Without settings, the API answers `503` with a generic message and logs which check failed.

## Not available on this demo

Hosted AI and voice transcription (practice questions only), the coding runner, and account email. Accounts on
the laptop copy are separate from accounts here. Preview deployments use the same production checks, so browser
writes work only on the production URL.

## Checks after deploying

`/api/health` returns `{"ok":true,"database":"connected"}`; register, sign in and out, refresh a deep link,
complete a practice interview (the next question appears after each answer), and confirm a cross-origin POST is
rejected with `403`.
