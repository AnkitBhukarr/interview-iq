import type { IncomingMessage, ServerResponse } from 'node:http';
import mongoose from 'mongoose';
import { waitUntil } from '@vercel/functions';
import { app } from './app.js';
import { checkConfiguration } from './startup.js';
import { drainBackgroundWork } from './services/interviewJobs.js';
import { operationalEvent } from './services/monitoring.js';

// Vercel Function entry (api/index.js re-exports this). The same Express app as the long-running server, with:
// - configuration checked and the database connected once per instance (reused while the instance stays warm);
// - background work (answer processing, challenges, account deletion) drained after each response via waitUntil,
//   because a function has no always-on worker loop.
let ready: Promise<void> | undefined;
function prepare() {
  ready ??= (async () => {
    const { mongoUri } = checkConfiguration();
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 5 });
  })().catch(err => { ready = undefined; throw err; });
  return ready;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try { await prepare(); }
  catch (err) {
    // The message names the failed check (never a secret); details stay in the function log.
    console.error('API start-up failed:', (err as Error).message);
    operationalEvent('serverless_start_failed', 'ERROR');
    res.statusCode = 503; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify({ error: 'The service is starting up or unavailable. Please try again shortly.' }));
    return;
  }
  // Daily Vercel Cron (vercel.json) as a safety net for account deletions when the site has no traffic.
  // Vercel sends "Authorization: Bearer <CRON_SECRET>"; without a configured secret the path does not exist.
  if (req.url?.split('?')[0] === '/api/internal/drain') {
    const secret = process.env.CRON_SECRET;
    if (!secret || secret.length < 32 || req.headers.authorization !== `Bearer ${secret}`) { res.statusCode = 404; res.end(); return; }
    await drainBackgroundWork();
    res.statusCode = 204; res.end(); return;
  }
  // Registered now (during the request) so the platform keeps the instance alive until the drain finishes.
  waitUntil(new Promise<void>(resolve => res.once('close', resolve)).then(() => drainBackgroundWork()));
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
