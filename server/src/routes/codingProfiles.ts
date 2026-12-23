import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { CodingProfile, MAX_ACCOUNTS, MAX_ACCOUNTS_PER_SITE, PLATFORMS, type Account, type Platform } from '../models/CodingProfile.js';
import { applyResult, fetchAccounts, parseHandle, PLATFORM_LABEL, profileView, REFRESH_COOLDOWN_MS, SITES, siteList } from '../services/codingProfiles.js';
import { consumeQuota } from '../services/quotas.js';

// Coding profile tracker: a person's accounts on coding sites and the public stats those sites show.
const router = Router();
router.use(requireAuth);
const userId = (req: unknown) => (req as AuthRequest).userId;
const view = (doc: Parameters<typeof profileView>[0]) => ({ ...profileView(doc), sites: siteList(), limits: { perSite: MAX_ACCOUNTS_PER_SITE, total: MAX_ACCOUNTS } });

// The first release kept one LeetCode, Codeforces and GitHub username in fixed fields; they become accounts.
async function load(id: string) {
  const raw = await CodingProfile.collection.findOne({ userId: new mongoose.Types.ObjectId(id) });
  const legacy = (['leetcode', 'codeforces', 'github'] as const).filter(p => raw?.[p]?.handle);
  if (raw && legacy.length) {
    const accounts = legacy.map(p => ({ _id: new mongoose.Types.ObjectId(), platform: p, handle: raw[p].handle, status: raw[p].status ?? 'pending',
      stats: raw[p].stats ?? null, fetchedAt: raw[p].fetchedAt, checkedAt: raw[p].checkedAt, addedAt: raw.createdAt ?? new Date() }));
    await CodingProfile.collection.updateOne({ _id: raw._id }, { $push: { accounts: { $each: accounts } } as any, $unset: { leetcode: '', codeforces: '', github: '' } });
  }
  return CodingProfile.findOne({ userId: id }).lean();
}

// Reads each account and stores the result, unless it was removed meanwhile.
async function refreshAccounts(id: string, accounts: Pick<Account, '_id' | 'platform' | 'handle' | 'stats' | 'fetchedAt'>[], now: Date) {
  const results = await fetchAccounts(accounts, now);
  await Promise.all(accounts.map((account, i) => {
    const fields = applyResult(account, results[i], now);
    return CodingProfile.updateOne({ userId: id, 'accounts._id': account._id },
      { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`accounts.$.${k}`, v ?? null])) });
  }));
}
const readable = (a: Pick<Account, 'platform'>) => SITES[a.platform].stats;

router.get('/', async (req, res, next) => {
  try { res.json(view(await load(userId(req)))); }
  catch (err) { next(err); }
});

// Add one account: a username or profile link on one site. Sites with readable stats are read straight away.
router.post('/accounts', async (req, res, next) => {
  try {
    const body = z.object({ platform: z.enum(PLATFORMS), handle: z.string().max(200) }).strict().safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: 'Choose a site and enter a username.' }); return; }
    const platform: Platform = body.data.platform;
    const handle = parseHandle(platform, body.data.handle);
    if (!handle) { res.status(400).json({ error: `That is not a valid ${PLATFORM_LABEL[platform]} username or profile link.`, platform }); return; }
    const id = userId(req);
    await consumeQuota(id, 'coding profile changes', 60, 86_400_000);
    const current = await load(id);
    const accounts = current?.accounts ?? [];
    if (accounts.some(a => a.platform === platform && a.handle.toLowerCase() === handle.toLowerCase())) {
      res.status(409).json({ error: `${PLATFORM_LABEL[platform]} account “${handle}” is already added.`, platform }); return;
    }
    if (accounts.filter(a => a.platform === platform).length >= MAX_ACCOUNTS_PER_SITE) {
      res.status(409).json({ error: `You can add up to ${MAX_ACCOUNTS_PER_SITE} ${PLATFORM_LABEL[platform]} accounts.`, platform }); return;
    }
    if (accounts.length >= MAX_ACCOUNTS) { res.status(409).json({ error: `You can add up to ${MAX_ACCOUNTS} accounts in all.`, platform }); return; }
    const now = new Date();
    const account = { _id: new mongoose.Types.ObjectId(), platform, handle, status: readable({ platform }) ? 'pending' as const : 'linked' as const, stats: null, addedAt: now };
    if (!current) await CodingProfile.updateOne({ userId: id }, { $setOnInsert: { accounts: [] } }, { upsert: true });
    // The size check in the filter keeps two quick additions from going over the limit together.
    const added = await CodingProfile.updateOne({ userId: id, [`accounts.${MAX_ACCOUNTS - 1}`]: { $exists: false } }, { $push: { accounts: account } });
    if (!added.modifiedCount) { res.status(409).json({ error: `You can add up to ${MAX_ACCOUNTS} accounts in all.`, platform }); return; }
    if (readable(account)) await refreshAccounts(id, [account], now);
    res.status(201).json(view(await CodingProfile.findOne({ userId: id }).lean()));
  } catch (err) { next(err); }
});

router.delete('/accounts/:accountId', async (req, res, next) => {
  try {
    const id = userId(req);
    if (!mongoose.isValidObjectId(req.params.accountId)) { res.status(404).json({ error: 'Account not found.' }); return; }
    await load(id);
    const removed = await CodingProfile.updateOne({ userId: id }, { $pull: { accounts: { _id: new mongoose.Types.ObjectId(req.params.accountId) } } });
    if (!removed.modifiedCount) { res.status(404).json({ error: 'Account not found.' }); return; }
    // Removing the last account removes the record.
    await CodingProfile.deleteOne({ userId: id, accounts: { $size: 0 } });
    res.json(view(await CodingProfile.findOne({ userId: id }).lean()));
  } catch (err) { next(err); }
});

// Read every account again, at most once every ten minutes.
router.post('/refresh', async (req, res, next) => {
  try {
    const id = userId(req);
    const now = new Date();
    const current = await load(id);
    const accounts = (current?.accounts ?? []).filter(readable);
    if (!current || !accounts.length) { res.status(404).json({ error: 'Add an account on a site with stats first.' }); return; }
    if (current.refreshedAt && now.getTime() - new Date(current.refreshedAt).getTime() < REFRESH_COOLDOWN_MS) {
      const at = new Date(new Date(current.refreshedAt).getTime() + REFRESH_COOLDOWN_MS);
      res.setHeader('Retry-After', Math.max(1, Math.ceil((at.getTime() - now.getTime()) / 1000)));
      res.status(429).json({ error: 'Your profiles were refreshed a few minutes ago.', code: 'REFRESH_COOLDOWN', nextRefreshAt: at.toISOString() }); return;
    }
    await consumeQuota(id, 'coding profile refreshes', 40, 86_400_000);
    // Claimed first, so two tabs refreshing at once read each site only once.
    const claimed = await CodingProfile.updateOne({ _id: current._id, refreshedAt: current.refreshedAt ?? { $exists: false } }, { $set: { refreshedAt: now } });
    if (claimed.modifiedCount) await refreshAccounts(id, accounts, now);
    res.json(view(await CodingProfile.findOne({ userId: id }).lean()));
  } catch (err) { next(err); }
});

export default router;
