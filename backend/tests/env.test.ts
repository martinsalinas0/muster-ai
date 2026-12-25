import { describe, expect, it } from 'vitest';
import { resolveTestDatabaseUrl } from '../src/config/test-db-guard.ts';

describe('test database guard', () => {
  it('rejects a missing TEST_DATABASE_URL', () => {
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: 'postgres://h/muster' })).toThrow(/not set/);
  });

  it('rejects a TEST_DATABASE_URL equal to DATABASE_URL', () => {
    const url = 'postgres://h/muster_test';
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: url, TEST_DATABASE_URL: url })).toThrow(/differ/);
  });

  it('rejects a database name without "test"', () => {
    expect(() =>
      resolveTestDatabaseUrl({ DATABASE_URL: 'postgres://h/a', TEST_DATABASE_URL: 'postgres://h/muster' }),
    ).toThrow(/contain "test"/);
  });

  it('accepts a separate test database', () => {
    expect(
      resolveTestDatabaseUrl({ DATABASE_URL: 'postgres://h/muster', TEST_DATABASE_URL: 'postgres://h/muster_test?sslmode=require' }),
    ).toBe('postgres://h/muster_test?sslmode=require');
  });
});
