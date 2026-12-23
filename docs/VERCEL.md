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
| `CLIENT_ORIGIN` | `https://interviewiq-prep.vercel.app` (exact production origin) |
| `BASIC_DEMO` | `false` (set `true` to show the demo-limitations notice above every page) |
| `AI_PROVIDER` | `practice`, or `compatible` with Groq (below) |
| `EMAIL_DELIVERY_ENABLED` | `false` |
| `TRUST_PROXY_HOPS` | `1` |
| `SERVE_CLIENT` | `false` |

The site's address is `interviewiq-prep.vercel.app`, added under Project → Settings → Domains (any free
`*.vercel.app` name works). The API accepts browser writes only from `CLIENT_ORIGIN`, so the project's first address,
`interview-iq-woad-eight.vercel.app`, redirects to it (`redirects` in `vercel.json`). To rename again: add the new
domain, set `CLIENT_ORIGIN` to it and point that redirect at it. Sign-ins do not carry over to a new address.

Atlas network access must allow `0.0.0.0/0`, because Vercel Functions have no fixed outbound IP addresses on the
free plan. Protection then rests on the generated database passwords, least-privilege users and TLS. Settings
apply to the next deployment: redeploy after changing them.

Without settings, the API answers `503` with a generic message and logs which check failed.

## Hosted AI and voice answers with Groq's free plan

Create an API key in GroqCloud (console.groq.com → API Keys; free plan) and add it to the project as
`GROQ_API_KEY` (Production, Sensitive). The Vercel Marketplace Groq integration, where offered, adds the same variable
for you; in December 2026 its page had no install button. The API uses `GROQ_API_KEY` only when `LLM_BASE_URL` is
exactly Groq's endpoint; `LLM_GATEWAY_TOKEN`, if set, takes precedence.

| Name | Value |
| --- | --- |
| `AI_PROVIDER` | `compatible` |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_PROVIDER_NAME` | `Groq` (shown in the AI processing permission) |
| `INTERVIEWER_MODEL` | `openai/gpt-oss-20b` |
| `JUDGE_MODEL` | `openai/gpt-oss-120b` (scoring matters most, so the judge gets the larger model) |
| `LLM_REASONING_EFFORT` | `low` (how long gpt-oss thinks before answering; thinking counts as output) |
| `LLM_MAX_OUTPUT_TOKENS` | `4000` (caps every call; the free plan allows 8K tokens a minute per model, output included) |
| `TRANSCRIPTION_MODEL` | `whisper-large-v3-turbo` (leave unset to keep voice answers off) |

Groq lists strict JSON-schema outputs only for some models (gpt-oss and a few others; see its structured outputs
docs); the API needs them. The two slots use different models so each has its own free-plan limits: on the free plan
each allows 30 requests and 8K tokens a minute, 1K requests and 200K tokens a day; whisper allows 20 requests a
minute and 2K a day (December 2026). That suits personal practice and a few testers, not a public launch. A failed
call is logged with its slot, model, HTTP status, provider error code and finish reason (never its text).
Turn on Zero Data Retention in GroqCloud → Data Controls. With `BASIC_DEMO=true`, the demo notice then says AI interviews are on. After each answer in an AI interview, the
question just answered also gets a correct answer (technical) or an example answer (behavioral, HR), written by the
interviewer model from the question alone and shown above the next question and on the results page.

## Coding profiles

The Coding profiles page reads LeetCode, Codeforces, CodeChef, AtCoder, GeeksforGeeks, HackerRank and GitHub from the
function (see [coding profiles](CODING_PROFILES.md)).
It needs no settings. Optionally add `GITHUB_TOKEN` (a GitHub token with no scopes, Sensitive) if GitHub's
60-requests-an-hour limit per address is reached; Vercel Functions share outbound addresses with other projects.

## Not available on this demo

The coding runner and account email (and hosted AI until Groq is set up as above). Accounts on
the laptop copy are separate from accounts here. Preview deployments use the same production checks, so browser
writes work only on the production URL.

## Checks after deploying

`/api/health` returns `{"ok":true,"database":"connected"}`; register, sign in and out, refresh a deep link,
complete a practice interview (the next question appears after each answer), and confirm a cross-origin POST is
rejected with `403`.
