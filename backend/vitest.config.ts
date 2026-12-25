import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Load backend/.env if present so TEST_DATABASE_URL is available.
// The app refuses to run tests unless TEST_DATABASE_URL is set, differs from
// DATABASE_URL, and its database name contains "test".
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/setup/global-setup.ts'],
    setupFiles: ['tests/setup/per-file.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-only-secret-that-is-at-least-32-characters-long',
      BCRYPT_COST: '4',
      AUTH_RATE_LIMIT_MAX: '10000',
      APP_URL: 'http://localhost:3000',
    },
  },
});
