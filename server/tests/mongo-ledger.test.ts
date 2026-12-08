import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, ObjectId } from 'mongodb';
import { writeDeletionReceipt, ledgerBucket } from '../src/services/deletionLedger.js';
import { readMongoDeletionLedger, reconcileDeletions } from '../src/services/deletionRestore.js';

let mongo: MongoMemoryServer;
let client: MongoClient;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  client = new MongoClient(mongo.getUri()); await client.connect();
}, 120_000);
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await client?.close(); await mongo?.stop(); });

it('preserves the first receipt across retries and suppresses deleted users in an isolated app restore', async () => {
  vi.stubEnv('DELETION_LEDGER_BUCKET', '');
  vi.stubEnv('DELETION_LEDGER_MONGODB_URI', mongo.getUri('ledger'));
  vi.stubEnv('MONGODB_URI', mongo.getUri('app'));
  const userId = new ObjectId(), survivor = new ObjectId(), at = new Date('2026-01-01T00:00:00Z');
  await writeDeletionReceipt(userId.toHexString(), at);
  await writeDeletionReceipt(userId.toHexString(), new Date());
  const receipts = await readMongoDeletionLedger();
  expect(receipts).toEqual([{ version: 1, userId: userId.toHexString(), requestedAt: at.toISOString() }]);
  const restored = client.db('restored');
  await restored.collection('users').insertMany([{ _id: userId }, { _id: survivor }]);
  await restored.collection('interviews').insertOne({ userId });
  await reconcileDeletions(restored, receipts);
  expect(await restored.collection('users').findOne({ _id: userId })).toBeNull();
  expect(await restored.collection('users').findOne({ _id: survivor })).not.toBeNull();
  expect(await client.db('ledger').collection('receipts').countDocuments()).toBe(1);
});

it('fails closed on ambiguous providers, unsafe production access and shared app database', () => {
  vi.stubEnv('MONGODB_URI', mongo.getUri('app'));
  vi.stubEnv('DELETION_LEDGER_MONGODB_URI', mongo.getUri('app'));
  expect(() => ledgerBucket()).toThrow('separate');
  vi.stubEnv('DELETION_LEDGER_MONGODB_URI', mongo.getUri('ledger'));
  vi.stubEnv('DELETION_LEDGER_BUCKET', 'also-configured');
  expect(() => ledgerBucket()).toThrow('only one');
  vi.stubEnv('DELETION_LEDGER_BUCKET', '');
  vi.stubEnv('NODE_ENV', 'production');
  expect(() => ledgerBucket()).toThrow('TLS');
});

it('does not accept an empty or malformed ledger as a valid restore source', async () => {
  vi.stubEnv('DELETION_LEDGER_MONGODB_URI', mongo.getUri('invalid_ledger'));
  await expect(readMongoDeletionLedger()).rejects.toThrow('Empty ledger');
  await client.db('invalid_ledger').collection('receipts').insertOne({ unexpected: 'invalid' });
  await expect(readMongoDeletionLedger()).rejects.toThrow('Invalid deletion ledger entry');
});

it('does not acknowledge receipts when the database is unavailable', async () => {
  vi.stubEnv('DELETION_LEDGER_BUCKET', '');
  vi.stubEnv('DELETION_LEDGER_MONGODB_URI', 'mongodb://127.0.0.1:1/ledger');
  await expect(writeDeletionReceipt(new ObjectId().toHexString(), new Date())).rejects.toThrow('unavailable');
}, 15_000);
