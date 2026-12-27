import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { runMigrations } from '../src/db/migrate.ts';
import { env } from '../src/config/env.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

const FK_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const NOT_NULL_VIOLATION = '23502';

interface Tenant {
  companyId: string;
  userId: string;
  customerId: string;
  contractorId: string;
  employeeId: string;
}

async function makeTenant(label: string): Promise<Tenant> {
  const companyId = await insertRow('companies', { name: `${label} Co` });
  const userId = await insertRow('users', {
    company_id: companyId,
    email: `employee@${label}.test`,
    password_hash: 'x',
    role: 'employee',
    first_name: `${label} Employee`,
  });
  const customerId = await insertRow('customers', { company_id: companyId, business_name: `${label} Customer` });
  const contractorId = await insertRow('contractors', {
    company_id: companyId,
    business_name: `${label} Contractor`,
    email: `contractor@${label}.test`,
  });
  const employeeId = await insertRow('employees', { company_id: companyId, user_id: userId, first_name: `${label} Employee` });
  return { companyId, userId, customerId, contractorId, employeeId };
}

let a: Tenant;
let b: Tenant;

beforeAll(async () => {
  a = await makeTenant('alpha');
  b = await makeTenant('bravo');
});

describe('migrations', () => {
  it('are already applied and re-running is a no-op', async () => {
    expect(await runMigrations(env.databaseUrl)).toEqual([]);
    const { rows } = await pool.query('SELECT version FROM schema_migrations ORDER BY version');
    expect(rows.map((r) => r.version)).toContain('0001_initial_schema');
  });
});

describe('tenant isolation enforced by the database', () => {
  it('accepts a job whose references all belong to the same company', async () => {
    const id = await insertRow('jobs', {
      company_id: a.companyId,
      customer_id: a.customerId,
      contractor_id: a.contractorId,
      assigned_employee_id: a.employeeId,
      title: 'Same-company job',
    });
    expect(id).toBeTruthy();
  });

  it("rejects a job that references another company's customer", async () => {
    const code = await pgErrorCode(
      insertRow('jobs', { company_id: a.companyId, customer_id: b.customerId, title: 'Cross-tenant' }),
    );
    expect(code).toBe(FK_VIOLATION);
  });

  it("rejects a job that references another company's contractor", async () => {
    const code = await pgErrorCode(
      insertRow('jobs', {
        company_id: a.companyId,
        customer_id: a.customerId,
        contractor_id: b.contractorId,
        title: 'Cross-tenant',
      }),
    );
    expect(code).toBe(FK_VIOLATION);
  });

  it("rejects a job that references another company's employee", async () => {
    const code = await pgErrorCode(
      insertRow('jobs', {
        company_id: a.companyId,
        customer_id: a.customerId,
        assigned_employee_id: b.employeeId,
        title: 'Cross-tenant',
      }),
    );
    expect(code).toBe(FK_VIOLATION);
  });

  it("rejects moving an existing job onto another company's customer", async () => {
    const jobId = await insertRow('jobs', { company_id: a.companyId, customer_id: a.customerId, title: 'Move me' });
    const code = await pgErrorCode(pool.query('UPDATE jobs SET customer_id = $1 WHERE id = $2', [b.customerId, jobId]));
    expect(code).toBe(FK_VIOLATION);
  });

  it("rejects linking an employee, customer, or contractor to another company's user", async () => {
    const strayUser = await insertRow('users', {
      company_id: b.companyId,
      email: 'stray@bravo.test',
      password_hash: 'x',
      role: 'customer',
      first_name: 'Stray',
    });
    expect(
      await pgErrorCode(insertRow('employees', { company_id: a.companyId, user_id: strayUser, first_name: 'X' })),
    ).toBe(FK_VIOLATION);
    expect(
      await pgErrorCode(insertRow('customers', { company_id: a.companyId, user_id: strayUser, business_name: 'X' })),
    ).toBe(FK_VIOLATION);
    expect(
      await pgErrorCode(
        insertRow('contractors', { company_id: a.companyId, user_id: strayUser, business_name: 'X', email: 'x@alpha.test' }),
      ),
    ).toBe(FK_VIOLATION);
  });

  it('rejects a refresh token whose company does not match its user', async () => {
    const code = await pgErrorCode(
      insertRow('refresh_tokens', {
        company_id: b.companyId,
        user_id: a.userId,
        token_hash: 'mismatch',
        family_id: a.userId,
        expires_at: new Date(Date.now() + 60_000),
      }),
    );
    expect(code).toBe(FK_VIOLATION);
  });

  it('rejects a password reset token whose company does not match its user', async () => {
    const token = { user_id: a.userId, token_hash: 'mismatch', expires_at: new Date(Date.now() + 60_000) };
    expect(await pgErrorCode(insertRow('password_reset_tokens', { ...token, company_id: b.companyId }))).toBe(FK_VIOLATION);
  });

  it("rejects a job note that references another company's job or author", async () => {
    const jobA = await insertRow('jobs', { company_id: a.companyId, customer_id: a.customerId, title: 'A' });
    const jobB = await insertRow('jobs', { company_id: b.companyId, customer_id: b.customerId, title: 'B' });
    const note = { company_id: a.companyId, author_name: 'X', body: 'x' };
    expect(await pgErrorCode(insertRow('job_notes', { ...note, job_id: jobB }))).toBe(FK_VIOLATION);
    expect(await pgErrorCode(insertRow('job_notes', { ...note, job_id: jobA, author_user_id: b.userId }))).toBe(
      FK_VIOLATION,
    );
    expect(await insertRow('job_notes', { ...note, job_id: jobA, author_user_id: a.userId })).toBeTruthy();
  });

  it('requires company_id on every tenant table', async () => {
    expect(await pgErrorCode(insertRow('customers', { business_name: 'No company' }))).toBe(NOT_NULL_VIOLATION);
    expect(await pgErrorCode(insertRow('contractors', { business_name: 'No company', email: 'n@c.test' }))).toBe(
      NOT_NULL_VIOLATION,
    );
    expect(await pgErrorCode(insertRow('jobs', { customer_id: a.customerId, title: 'No company' }))).toBe(
      NOT_NULL_VIOLATION,
    );
  });
});

describe('constraints', () => {
  it('makes login emails unique globally and case-insensitively', async () => {
    const code = await pgErrorCode(
      insertRow('users', {
        company_id: b.companyId,
        email: 'EMPLOYEE@alpha.test',
        password_hash: 'x',
        role: 'owner',
        first_name: 'Dup',
      }),
    );
    expect(code).toBe(UNIQUE_VIOLATION);
  });

  it('makes contractor emails unique per company but allows the same email in another company', async () => {
    expect(
      await pgErrorCode(
        insertRow('contractors', { company_id: a.companyId, business_name: 'Dup', email: 'CONTRACTOR@alpha.test' }),
      ),
    ).toBe(UNIQUE_VIOLATION);
    const id = await insertRow('contractors', { company_id: b.companyId, business_name: 'Same email', email: 'contractor@alpha.test' });
    expect(id).toBeTruthy();
  });

  it('requires a customer on every job', async () => {
    expect(await pgErrorCode(insertRow('jobs', { company_id: a.companyId, title: 'No customer' }))).toBe(
      NOT_NULL_VIOLATION,
    );
  });

  it('requires a user on every employee', async () => {
    expect(await pgErrorCode(insertRow('employees', { company_id: a.companyId, first_name: 'No user' }))).toBe(
      NOT_NULL_VIOLATION,
    );
  });

  it('only allows known job statuses and roles', async () => {
    expect(
      await pgErrorCode(insertRow('jobs', { company_id: a.companyId, customer_id: a.customerId, title: 'x', status: 'done' })),
    ).toBe(CHECK_VIOLATION);
    expect(
      await pgErrorCode(
        insertRow('users', { company_id: a.companyId, email: 'r@alpha.test', password_hash: 'x', role: 'superuser', first_name: 'x' }),
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it('rejects a scheduled end before the start', async () => {
    const code = await pgErrorCode(
      insertRow('jobs', {
        company_id: a.companyId,
        customer_id: a.customerId,
        title: 'Backwards',
        scheduled_start: '2027-01-02T10:00:00Z',
        scheduled_end: '2027-01-02T09:00:00Z',
      }),
    );
    expect(code).toBe(CHECK_VIOLATION);
  });
});

describe('delete rules', () => {
  it('blocks deleting a customer that has jobs', async () => {
    const customerId = await insertRow('customers', { company_id: a.companyId, business_name: 'Has jobs' });
    await insertRow('jobs', { company_id: a.companyId, customer_id: customerId, title: 'Keeps customer' });
    expect(await pgErrorCode(pool.query('DELETE FROM customers WHERE id = $1', [customerId]))).toBe(FK_VIOLATION);
  });

  it('clears the contractor and employee on jobs when they are deleted, keeping company_id', async () => {
    const userId = await insertRow('users', {
      company_id: a.companyId,
      email: 'temp.employee@alpha.test',
      password_hash: 'x',
      role: 'employee',
      first_name: 'Temp',
    });
    const employeeId = await insertRow('employees', { company_id: a.companyId, user_id: userId, first_name: 'Temp' });
    const contractorId = await insertRow('contractors', { company_id: a.companyId, business_name: 'Temp', email: 'temp@alpha.test' });
    const jobId = await insertRow('jobs', {
      company_id: a.companyId,
      customer_id: a.customerId,
      contractor_id: contractorId,
      assigned_employee_id: employeeId,
      title: 'Loses assignees',
    });

    await pool.query('DELETE FROM contractors WHERE id = $1', [contractorId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]); // cascades to the employee

    const { rows } = await pool.query('SELECT company_id, contractor_id, assigned_employee_id FROM jobs WHERE id = $1', [jobId]);
    expect(rows[0]).toEqual({ company_id: a.companyId, contractor_id: null, assigned_employee_id: null });
  });

  it('keeps updated_at current on update', async () => {
    const before = (await pool.query('SELECT updated_at FROM customers WHERE id = $1', [a.customerId])).rows[0].updated_at;
    await pool.query('UPDATE customers SET notes = $1 WHERE id = $2', ['touched', a.customerId]);
    const after = (await pool.query('SELECT updated_at FROM customers WHERE id = $1', [a.customerId])).rows[0].updated_at;
    expect(after.getTime()).toBeGreaterThan(before.getTime());
  });
});
