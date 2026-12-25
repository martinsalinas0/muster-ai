import { resolveTestDatabaseUrl } from '../../src/config/test-db-guard.ts';
import { runMigrations } from '../../src/db/migrate.ts';

/**
 * Runs once before all test files. Refuses to continue unless the test
 * database guard passes, then brings the test database schema up to date.
 */
export default async function setup() {
  const url = resolveTestDatabaseUrl(process.env);
  await runMigrations(url);
}
