// Vercel Function: the whole Express API, built from server/src/serverless.ts into server/dist by vercel.json's
// buildCommand. vercel.json rewrites /api/* and /.well-known/did.json here; the original path stays in req.url.
// This file only runs on Vercel, which is always a public HTTPS deployment, so production checks apply
// (exact HTTPS origin, Secure cookies, TLS-only deletion ledger). Set before the app's modules load.
process.env.NODE_ENV = 'production';
const { default: handler } = await import('../server/dist/serverless.js');
export default handler;
