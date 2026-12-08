import { readRateCard } from './services/usageCost.js';
import { quotaLimit } from './services/quotas.js';
import { interviewMode } from './services/ai.js';
import { ledgerBucket } from './services/deletionLedger.js';

// Configuration checks shared by the long-running server (index.ts) and the Vercel Function (serverless.ts).
// They throw before any request is served, so a misconfigured deployment fails loudly instead of half-working.
export function checkConfiguration() {
  if (!process.env.MONGODB_URI) throw new Error('Missing MONGODB_URI. See server/.env.example');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
  if (process.env.JWT_SECRET.startsWith('replace-with-')) throw new Error('Replace the example JWT_SECRET before starting.');
  if (process.env.NODE_ENV === 'production') {
    const origin = new URL(process.env.CLIENT_ORIGIN || '');
    if (origin.protocol !== 'https:' || origin.origin !== process.env.CLIENT_ORIGIN) throw new Error('Production CLIENT_ORIGIN must be an exact HTTPS origin.');
  }
  quotaLimit('INTERVIEW_WRITES_PER_15_MIN', 40);
  quotaLimit('INTERVIEWS_PER_DAY', 20);
  quotaLimit('AI_CALLS_PER_DAY', 100);
  const mode = interviewMode(); // Fail before serving if the selected provider is misconfigured.
  readRateCard();
  ledgerBucket(); // A production deployment must not silently omit restore protection.
  return { mongoUri: process.env.MONGODB_URI, mode };
}
