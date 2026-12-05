import mongoose from 'mongoose';
import { config } from './config.js';
import { createApp } from './app.js';
import { seedDemo } from './seed.js';

async function main() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 15_000 });
  await mongoose.syncIndexes(); // makes sure unique / TTL indexes exist
  console.log('MongoDB connected');

  if (config.seed.enabled) await seedDemo({ password: config.seed.password });

  const app = createApp();
  const server = app.listen(config.port, () => console.log(`API listening on :${config.port} (${config.env})`));

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err.message);
  process.exit(1);
});
