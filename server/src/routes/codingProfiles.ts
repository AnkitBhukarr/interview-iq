import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { CodingProfile, PLATFORMS, type Platform, type PlatformEntry } from '../models/CodingProfile.js';
import { applyResult, fetchPlatform, parseHandle, PLATFORM_LABEL, profileView, REFRESH_COOLDOWN_MS } from '../services/codingProfiles.js';
import { consumeQuota } from '../services/quotas.js';

// Coding profile tracker: a person's LeetCode, Codeforces and GitHub usernames and the public stats those sites show.
const router = Router();
router.use(requireAuth);
const userId = (req: unknown) => (req as AuthRequest).userId;

// Reads each site and stores the result, unless the username was changed or removed meanwhile.
async function refreshEntries(id: string, entries: [Platform, PlatformEntry][], now: Date) {
  const results = await Promise.all(entries.map(async ([platform, entry]) => [platform, entry, await fetchPlatform(platform, entry.handle, now)] as const));
  for (const [platform, entry, result] of results) {
    await CodingProfile.updateOne({ userId: id, [`${platform}.handle`]: entry.handle }, { $set: { [platform]: applyResult(entry, result, now) } });
  }
}

router.get('/', async (req, res, next) => {
  try { res.json(profileView(await CodingProfile.findOne({ userId: userId(req) }).lean())); }
  catch (err) { next(err); }
});

// Add, change or remove usernames (an empty value removes one). Changed usernames are read straight away.
router.put('/', async (req, res, next) => {
  try {
    const body = z.object(Object.fromEntries(PLATFORMS.map(p => [p, z.string().max(200).optional()]))).strict().safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: 'Send LeetCode, Codeforces or GitHub usernames.' }); return; }
    const wanted = new Map<Platform, string>();
    for (const platform of PLATFORMS) {
      const value = (body.data as Record<string, string | undefined>)[platform];
      if (value === undefined) continue;
      const handle = parseHandle(platform, value);
      if (handle === null) { res.status(400).json({ error: `That is not a valid ${PLATFORM_LABEL[platform]} username or profile link.`, platform }); return; }
      wanted.set(platform, handle);
    }
    const id = userId(req);
    await consumeQuota(id, 'coding profile changes', 30, 86_400_000);
    const current = await CodingProfile.findOne({ userId: id }).lean();
    const set: Record<string, PlatformEntry> = {};
    const unset: Record<string, 1> = {};
    for (const [platform, handle] of wanted) {
      if (!handle) { if (current?.[platform]) unset[platform] = 1; }
      else if (current?.[platform]?.handle !== handle) set[platform] = { handle, status: 'pending', stats: null };
    }
    const now = new Date();
    // Reading a changed username counts as a refresh, so Refresh cannot read the same sites again straight away.
    if (Object.keys(set).length || Object.keys(unset).length) {
      await CodingProfile.updateOne({ userId: id }, { ...(Object.keys(set).length ? { $set: { ...set, refreshedAt: now } } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
    }
    await refreshEntries(id, Object.entries(set) as [Platform, PlatformEntry][], now);
    const saved = await CodingProfile.findOne({ userId: id }).lean();
    if (saved && !PLATFORMS.some(p => saved[p])) { await CodingProfile.deleteOne({ _id: saved._id }); res.json(profileView(null)); return; }
    res.json(profileView(saved));
  } catch (err) { next(err); }
});

// Read every linked site again, at most once every ten minutes.
router.post('/refresh', async (req, res, next) => {
  try {
    const id = userId(req);
    const now = new Date();
    const current = await CodingProfile.findOne({ userId: id }).lean();
    const entries = PLATFORMS.flatMap(p => (current?.[p] ? [[p, current[p]] as [Platform, PlatformEntry]] : []));
    if (!current || !entries.length) { res.status(404).json({ error: 'Add a username first.' }); return; }
    if (current.refreshedAt && now.getTime() - new Date(current.refreshedAt).getTime() < REFRESH_COOLDOWN_MS) {
      const at = new Date(new Date(current.refreshedAt).getTime() + REFRESH_COOLDOWN_MS);
      res.setHeader('Retry-After', Math.max(1, Math.ceil((at.getTime() - now.getTime()) / 1000)));
      res.status(429).json({ error: 'Your profiles were refreshed a few minutes ago.', code: 'REFRESH_COOLDOWN', nextRefreshAt: at.toISOString() }); return;
    }
    await consumeQuota(id, 'coding profile refreshes', 40, 86_400_000);
    // Claimed first, so two tabs refreshing at once read each site only once.
    const claimed = await CodingProfile.updateOne({ _id: current._id, refreshedAt: current.refreshedAt ?? { $exists: false } }, { $set: { refreshedAt: now } });
    if (claimed.modifiedCount) await refreshEntries(id, entries, now);
    res.json(profileView(await CodingProfile.findOne({ userId: id }).lean()));
  } catch (err) { next(err); }
});

export default router;
