import { resolveTestDatabaseUrl } from '../../src/config/test-db-guard.ts';

/** Runs once before all test files. Fails fast if the test DB guard is not met. */
export default async function setup() {
  resolveTestDatabaseUrl(process.env);
}
