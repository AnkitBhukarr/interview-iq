import 'dotenv/config';
import mongoose from 'mongoose';
import { app } from './app.js';
import { startInterviewWorker } from './services/interviewJobs.js';
import { checkConfiguration } from './startup.js';

const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port.');
const { mongoUri, mode } = checkConfiguration();
try {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000 });
  const stopWorker = startInterviewWorker();
  const server = app.listen(port, () => console.log(`InterviewIQ API running on http://localhost:${port} (${mode} mode)`));
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    await stopWorker();
    await mongoose.disconnect();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} catch (err) {
  console.error('Database connection failed:', err);
  process.exit(1);
}
