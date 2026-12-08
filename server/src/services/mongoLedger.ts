import { MongoClient } from 'mongodb';

export function mongoLedgerConfig() {
  const uri = process.env.DELETION_LEDGER_MONGODB_URI?.trim();
  if (!uri) return undefined;
  let url: URL;
  try { url = new URL(uri); } catch { throw new Error('Invalid deletion ledger database'); }
  const database = url.pathname.slice(1);
  if (!['mongodb:', 'mongodb+srv:'].includes(url.protocol) || !/^[a-zA-Z0-9_-]+$/.test(database)
    || ['admin', 'config', 'local'].includes(database)) throw new Error('Invalid deletion ledger database');
  let appDatabase: string | undefined;
  try { appDatabase = process.env.MONGODB_URI ? new URL(process.env.MONGODB_URI).pathname.slice(1) : undefined; }
  catch { throw new Error('Invalid application database configuration'); }
  if (database === appDatabase) throw new Error('Deletion ledger must use a separate database');
  if (process.env.NODE_ENV === 'production' && (url.protocol !== 'mongodb+srv:' || url.searchParams.get('tls') === 'false'
    || url.searchParams.get('ssl') === 'false' || ['tlsInsecure', 'tlsAllowInvalidCertificates', 'tlsAllowInvalidHostnames']
      .some(key => url.searchParams.get(key) === 'true'))) throw new Error('Production deletion ledger requires TLS SRV access');
  return { uri, database, identifier: `mongodb:${url.hostname}/${database}` };
}

export async function withMongoLedger<T>(operation: (client: MongoClient, database: string) => Promise<T>) {
  const config = mongoLedgerConfig();
  if (!config) throw new Error('Deletion ledger database required');
  const client = new MongoClient(config.uri, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000,
    socketTimeoutMS: 5000, maxPoolSize: 1, retryWrites: true });
  try { await client.connect(); return await operation(client, config.database); }
  finally { await client.close(); }
}
