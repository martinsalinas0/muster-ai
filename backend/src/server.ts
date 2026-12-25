import { createApp } from './app.ts';
import { env } from './config/env.ts';
import { pool } from './db/pool.ts';
import { settleBackground } from './lib/background.ts';

const app = createApp();
const server = app.listen(env.port, () => {
  console.log(`Muster API listening on port ${env.port} (${env.nodeEnv})`);
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    settleBackground()
      .then(() => pool.end())
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
