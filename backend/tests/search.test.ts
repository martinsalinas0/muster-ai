import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;
let jobId: string;

const search = (s: Session, text: string) => request(app).get('/search').query({ search: text }).set(bearer(s));
const found = async (s: Session, text: string) => {
  const res = await search(s, text);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return Object.fromEntries(res.body.data.groups.map((g: { kind: string }) => [g.kind, g]));
};

async function fill(companyId: string, tag: string) {
  const company_id = companyId;
  const customer_id = await insertRow('customers', {
    company_id, first_name: 'Zelda', last_name: 'Quill', business_name: `${tag} Bakery`, phone: '555-7788', email: `${tag}@zq.test`, notes: 'zq-internal',
  });
  const job = await insertRow('jobs', { company_id, customer_id, title: `${tag} oven wiring`, amount_cents: 1 });
  await insertRow('contractors', { company_id, first_name: 'Zelda', last_name: 'Crew', business_name: `${tag} Crew`, email: `${tag}@crew.test` });
  const names = { first_name: 'Zelda', last_name: tag };
  const user_id = await insertRow('users', { company_id, ...names, email: `${tag}@staff.test`.toLowerCase(), password_hash: 'x', role: 'employee' });
  await insertRow('employees', { company_id, user_id, ...names });
  await insertRow('invoices', {
    company_id, customer_id, number: 7001, status: 'sent', issued_on: '2026-01-01', due_on: '2026-02-01', subtotal_cents: 5, tax_cents: 0, total_cents: 5,
  });
  return job;
}

beforeAll(async () => {
  owner = await registerCompany('find-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('find-b');
  jobId = await fill(owner.companyId, 'Mine');
  await fill(other.companyId, 'Theirs');
});

describe('GET /search', () => {
  it('looks in every list at once, and only in this company', async () => {
    const all = await found(owner, 'zelda');
    expect(Object.keys(all).sort()).toEqual(['contractors', 'customers', 'employees', 'invoices', 'jobs']);
    expect(all.jobs).toEqual({
      kind: 'jobs', total: 1, items: [{ id: jobId, title: 'Mine oven wiring', detail: 'Mine Bakery', status: 'new' }],
    });
    expect(all.customers.items[0]).toMatchObject({ title: 'Mine Bakery', detail: 'Zelda Quill' });
    expect(all.contractors.items[0]).toMatchObject({ title: 'Zelda Crew', detail: 'Mine Crew' });
    expect(JSON.stringify(all)).not.toContain('Theirs');
    expect(await found(owner, 'Theirs')).toEqual({});
    expect((await found(admin, '#7001')).invoices.items).toMatchObject([{ title: 'Invoice #7001', detail: 'Mine Bakery', status: 'sent' }]);
  });

  it('shows the first few and counts the rest', async () => {
    for (let i = 0; i < 7; i++) await insertRow('customers', { company_id: owner.companyId, first_name: 'Many', last_name: `N${i}` });
    const { customers } = await found(owner, 'many');
    expect(customers.items).toHaveLength(5);
    expect(customers.total).toBe(7);
  });

  it('gives an employee no invoices, and nothing by a hidden phone or note', async () => {
    expect(Object.keys(await found(employee, 'zelda')).sort()).toEqual(['contractors', 'customers', 'employees', 'jobs']);
    expect(await found(employee, '7001')).toEqual({});
    expect(await found(owner, 'zq-internal')).toEqual({});
    const hide = await request(app).patch('/customer-access/employee').set(bearer(owner)).send({ phone: false });
    expect(hide.status, JSON.stringify(hide.body)).toBe(200);
    expect(await found(employee, '555-7788')).toEqual({});
    expect(Object.keys(await found(owner, '555-7788'))).toEqual(['customers']);
  });

  it('is only for staff, and wants something to look for', async () => {
    expect((await search(contractor, 'zelda')).status).toBe(403);
    expect((await search(customer, 'zelda')).status).toBe(403);
    expect((await request(app).get('/search?search=zelda')).status).toBe(401);
    expect((await search(owner, ' a ')).status).toBe(400);
    // A sign that means something in a search matches only itself.
    expect(await found(owner, '%%')).toEqual({});
  });
});

it('finds jobs by customer in the job list, but not for a contractor', async () => {
  const { pool } = await import('../src/db/pool.ts');
  await pool.query('UPDATE jobs SET contractor_id = $2 WHERE id = $1', [jobId, contractor.profileId]);
  const list = async (s: Session, text: string) =>
    (await request(app).get('/jobs').query({ search: text }).set(bearer(s))).body.data.pagination.total;
  expect(await list(owner, 'quill')).toBe(1);
  expect(await list(contractor, 'quill')).toBe(0);
  expect(await list(contractor, 'oven')).toBe(1);
});
