import type pg from 'pg';
import type { Queryable } from './pool.ts';

/**
 * Runs a query scoped to one company.
 *
 * Rule: $1 is ALWAYS the companyId, taken from the verified JWT.
 * Your own values start at $2.
 *
 * - SELECT / UPDATE / DELETE (and CTEs) must filter on `company_id = $1`.
 * - INSERT must set company_id from $1.
 *
 * Takes the db handle so it works on the pool or inside a transaction.
 */
const FILTERS_ON_COMPANY = /\bcompany_id\s*=\s*\$1(?!\d)/i;
const USES_PARAM_1 = /\$1(?!\d)/;

export async function tenantQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(
  db: Queryable,
  companyId: string,
  sql: string,
  params: readonly unknown[] = [],
): Promise<pg.QueryResult<T>> {
  if (!companyId) {
    throw new Error('tenantQuery called without a companyId');
  }

  const isInsert = /^\s*insert\b/i.test(sql);
  if (isInsert) {
    if (!/\bcompany_id\b/i.test(sql) || !USES_PARAM_1.test(sql)) {
      throw new Error('tenantQuery INSERT must set company_id from $1');
    }
  } else if (!FILTERS_ON_COMPANY.test(sql)) {
    throw new Error('tenantQuery SQL must filter by company_id = $1');
  }

  return db.query<T>(sql, [companyId, ...params]);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

// Table names come from this map, never from caller input.
const OWNED_TABLES = {
  customers: 'customers',
  contractors: 'contractors',
  employees: 'employees',
  work_requests: 'work_requests',
} as const;

export type OwnedTable = keyof typeof OWNED_TABLES;

/**
 * True if the row exists AND belongs to the company.
 *
 * A malformed id returns false without querying: a failed query inside a
 * transaction would abort the whole transaction even if the error is caught.
 */
export async function belongsToCompany(
  db: Queryable,
  companyId: string,
  table: OwnedTable,
  id: string,
): Promise<boolean> {
  const name = OWNED_TABLES[table];
  if (!name) throw new Error(`belongsToCompany: unknown table ${String(table)}`);
  if (!isUuid(id)) return false;
  const result = await tenantQuery(db, companyId, `SELECT 1 FROM ${name} WHERE company_id = $1 AND id = $2`, [id]);
  return result.rowCount === 1;
}
