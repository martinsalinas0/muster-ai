// No side effects: safe to import from the Vitest global setup.

function databaseName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

/**
 * In tests the app must only ever talk to the dedicated test database.
 * This refuses to start unless TEST_DATABASE_URL is set, differs from
 * DATABASE_URL, and names a database containing "test".
 */
export function resolveTestDatabaseUrl(vars: { DATABASE_URL?: string; TEST_DATABASE_URL?: string }): string {
  const testUrl = vars.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL is not set. Tests never run against DATABASE_URL.');
  }
  if (vars.DATABASE_URL && testUrl === vars.DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL must differ from DATABASE_URL.');
  }
  if (!databaseName(testUrl).toLowerCase().includes('test')) {
    throw new Error('The database name in TEST_DATABASE_URL must contain "test".');
  }
  return testUrl;
}
