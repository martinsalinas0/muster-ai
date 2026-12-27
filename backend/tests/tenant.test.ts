import { beforeAll, describe, expect, it } from 'vitest';
import { pool, withTransaction } from '../src/db/pool.ts';
import { belongsToCompany, isUuid, tenantQuery } from '../src/db/tenant.ts';
import { insertRow } from './setup/sql.ts';

let companyA: string;
let companyB: string;
let customerA: string;
let customerB: string;

beforeAll(async () => {
  companyA = await insertRow('companies', { name: 'Alpha' });
  companyB = await insertRow('companies', { name: 'Bravo' });
  customerA = await insertRow('customers', { company_id: companyA, business_name: 'Alpha Customer' });
  customerB = await insertRow('customers', { company_id: companyB, business_name: 'Bravo Customer' });
});

describe('tenantQuery', () => {
  it('throws without a companyId', async () => {
    await expect(tenantQuery(pool, '', 'SELECT 1 FROM customers WHERE company_id = $1')).rejects.toThrow(
      /without a companyId/,
    );
  });

  it('throws when SQL does not filter on company_id = $1', async () => {
    await expect(tenantQuery(pool, companyA, 'SELECT * FROM customers')).rejects.toThrow(/must filter/);
    await expect(
      tenantQuery(pool, companyA, 'SELECT * FROM customers WHERE id = $2', [customerA]),
    ).rejects.toThrow(/must filter/);
  });

  it('does not accept company_id = $10 as a company filter', async () => {
    await expect(
      tenantQuery(pool, companyA, 'SELECT * FROM customers WHERE company_id = $10'),
    ).rejects.toThrow(/must filter/);
  });

  it('accepts the filter regardless of spacing and case', async () => {
    const r = await tenantQuery(pool, companyA, 'select id from customers where COMPANY_ID=$1');
    expect(r.rows.map((x) => x.id)).toEqual([customerA]);
  });

  it('only returns rows for the given company', async () => {
    const r = await tenantQuery(pool, companyB, 'SELECT id FROM customers WHERE company_id = $1');
    expect(r.rows.map((x) => x.id)).toEqual([customerB]);
  });

  it('cannot update another company row even with its id', async () => {
    const r = await tenantQuery(pool, companyA, 'UPDATE customers SET notes = $3 WHERE company_id = $1 AND id = $2', [
      customerB,
      'hijacked',
    ]);
    expect(r.rowCount).toBe(0);
    const check = await pool.query('SELECT notes FROM customers WHERE id = $1', [customerB]);
    expect(check.rows[0].notes).toBeNull();
  });

  it('requires INSERTs to set company_id from $1', async () => {
    await expect(tenantQuery(pool, companyA, 'INSERT INTO companies (name) VALUES ($2)', ['x'])).rejects.toThrow(
      /INSERT must set company_id/,
    );
    const r = await tenantQuery<{ company_id: string }>(
      pool,
      companyA,
      'INSERT INTO customers (company_id, business_name) VALUES ($1, $2) RETURNING company_id',
      ['Inserted'],
    );
    expect(r.rows[0]!.company_id).toBe(companyA);
  });
});

describe('belongsToCompany', () => {
  it('is true for the company own row', async () => {
    expect(await belongsToCompany(pool, companyA, 'customers', customerA)).toBe(true);
  });

  it("is false for another company's row", async () => {
    expect(await belongsToCompany(pool, companyA, 'customers', customerB)).toBe(false);
  });

  it('is false for a nonexistent id', async () => {
    expect(await belongsToCompany(pool, companyA, 'customers', '00000000-0000-4000-8000-000000000000')).toBe(false);
  });

  it('is false for a malformed id and leaves the transaction usable', async () => {
    const result = await withTransaction(async (client) => {
      const bad = await belongsToCompany(client, companyA, 'customers', 'not-a-uuid');
      const good = await belongsToCompany(client, companyA, 'customers', customerA);
      return { bad, good };
    });
    expect(result).toEqual({ bad: false, good: true });
  });

  it('rejects table names outside the allowlist at runtime', async () => {
    await expect(
      belongsToCompany(pool, companyA, 'users; DROP TABLE jobs' as never, customerA),
    ).rejects.toThrow(/unknown table/);
  });
});

describe('isUuid', () => {
  it('validates UUID strings', () => {
    expect(isUuid(customerA)).toBe(true);
    expect(isUuid('abc')).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});
