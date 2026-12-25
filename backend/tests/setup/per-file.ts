import { afterAll, beforeAll } from 'vitest';
import { pool } from '../../src/db/pool.ts';
import { truncateAll } from '../../src/db/seed.ts';
import { settleBackground } from '../../src/lib/background.ts';

// Every test file starts from an empty database.
beforeAll(async () => {
  await truncateAll(pool);
});

afterAll(async () => {
  await settleBackground();
  await pool.end();
});
