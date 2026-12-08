# Free Render + Atlas demo

> **Current hosting (8 December 2026):** the API runs as a Vercel Function in the same Vercel project as the
> website, because Render asked for payment details even for its free plan. See docs/VERCEL.md. The Atlas steps
> below still apply; `render.yaml` remains as an alternative host.

This is a new, separate demo database. Existing Google Cloud users, interviews, snapshots and deletion
receipts are not imported or removed. Use sample content; this demo is not a production data migration.

The Vercel frontend proxies to the Render API after deployment health and smoke checks pass.
`render.yaml` defines a free Node service in Singapore. Atlas uses the free M0 cluster in Singapore.
Keep `NODE_ENV=production`, `EMAIL_DELIVERY_ENABLED=false`, `BASIC_DEMO=true`, `AI_PROVIDER=practice`,
and `CLIENT_ORIGIN=https://interview-iq-woad-eight.vercel.app`. No AI keys, transcription model, SMTP
credentials, payment-provider keys or runner URL are configured.

Free Render services sleep when idle. Durable jobs resume on wakeup; cleanup is eventual, not an
always-running SLA. AI evaluation, hosted speech transcription and code execution are unavailable.
Practice interviews, history, account export, password changes and account deletion remain usable.

## Deletion receipts

`DELETION_LEDGER_MONGODB_URI` replaces the Google bucket for this deployment only. It must name a
database separate from `MONGODB_URI`, use SRV/TLS in production, and authenticate as a user with only
the INSERT privilege on its `receipts` collection. The app user has read/write rights only on the demo
application database. Credentials must never be committed or logged.

Receipts contain only an opaque user ID and deletion timestamp. A stable unique `_id`, majority writes,
and insert-only permissions preserve the original receipt across retries. Storage failures hold cleanup.
The existing Google storage backend remains supported; configuring both backends fails closed.

For an isolated app-database restore, provide a separate READ-only ledger credential and run
`node dist/scripts/reconcileDeletions.js --isolated-restore` with `RESTORE_MONGODB_URI` pointing to an
explicitly named loopback database and `DELETION_LEDGER_MONGODB_URI` pointing to the live ledger.
Never restore the receipt database alongside an older application snapshot. Separate databases on one
free cluster protect application-only restores, not deletion/loss or rollback of the entire cluster.
No new automated backup guarantee is claimed by this demo.

Atlas network access should allow only the Render service's published outbound ranges and temporary
operator addresses needed for validation. Do not use a universal `0.0.0.0/0` allowlist entry.

## Setting it up (owner steps, about 20 minutes, no card)

The website is already on Vercel (https://interview-iq-woad-eight.vercel.app), but its API requests still go
to the Google Cloud backend, which is off. These steps give it a free backend. Create the accounts yourself;
never paste passwords into chat.

### 1. MongoDB Atlas: free database

1. Sign up at https://www.mongodb.com/cloud/atlas/register and create a free **M0** cluster in
   **Singapore** (`ap-southeast-1`), next to the Render service.
2. Under **Database Access → Custom Roles**, create two roles:

   | Role | Action | Database | Collection |
   |---|---|---|---|
   | `ledgerInsert` | `insert` | `iq_ledger` | `receipts` |
   | `ledgerRead` | `find` | `iq_ledger` | `receipts` |

   `ledgerRead` is used only for restores.
3. Under **Database Access → Database Users**, add two users. Use Atlas's **Autogenerate** password for each.

   | User | Role |
   |---|---|
   | `iq_app` | built-in `readWrite` on database `iq_demo` |
   | `iq_ledger_writer` | `ledgerInsert` |

4. Under **Connect → Drivers**, copy the `mongodb+srv://…` address. Build two connection strings from it,
   replacing the password placeholders:

   ```
   MONGODB_URI                 = mongodb+srv://iq_app:<password>@<cluster-host>/iq_demo?retryWrites=true&w=majority
   DELETION_LEDGER_MONGODB_URI = mongodb+srv://iq_ledger_writer:<password>@<cluster-host>/iq_ledger?retryWrites=true&w=majority
   ```

5. Under **Network Access**, add Render's outbound IP ranges, as shown in step 2.4. Do not allow `0.0.0.0/0`.

### 2. Render: free API server

1. Sign up at https://render.com with GitHub, and let it see the private repository
   `Ankit008769/interview-iq`.
2. Choose **New → Blueprint** and pick the repository. Render reads `render.yaml` and proposes the free web
   service `interview-iq-demo` in Singapore.
3. When it asks for the two secrets, paste `MONGODB_URI` and `DELETION_LEDGER_MONGODB_URI` from step 1.
   `JWT_SECRET` is generated automatically.
4. Open the service's **Connect → Outbound** tab, copy its IP ranges into Atlas Network Access (step 1.5),
   then choose **Manual Deploy → Deploy latest commit**.
5. Open `https://<your-service>.onrender.com/api/health`. It should show `"ok":true` and
   `"aiMode":"practice"`. The first request after a quiet spell can take about a minute while the free
   service wakes up.

### 3. Point the website at Render

Send Claude (or whoever maintains the repo) the Render address. They then update the two `rewrites` in
`vercel.json` that point at `interview-iq-341474411884.asia-south1.run.app` to the Render address, and push.
Vercel redeploys automatically. Check these through https://interview-iq-woad-eight.vercel.app:
- registering and signing in;
- a practice interview to its results;
- reloading a deep link;
- signing out.

### What the free demo does not have

| Missing | Why |
|---|---|
| AI questions and scoring | No free host can run the models |
| Voice answers | The same reason |
| The coding lab | It needs the sandboxed runner |
| Account email | Off on purpose |

For the full app with AI and voice, use the laptop copy shared through Cloudflare
([SHARE_FROM_LAPTOP.md](SHARE_FROM_LAPTOP.md)), or switch Google Cloud billing back on.

## Checked on 8 December 2026

- **Render's build command**, run locally with `NODE_ENV=production`:
  - the original `npm ci --ignore-scripts` left out TypeScript, so `npm run build` would fail;
  - `--include=dev` fixes it. The build succeeds and `node dist/index.js` starts.
- **The production server with the demo settings** answers `/api/health` with `"aiMode":"practice"` and
  reports `basicDemo: true`. It rejects cross-origin writes and sends HSTS.
- **Unsafe deletion log.** It refuses to start with a non-TLS ledger connection.
