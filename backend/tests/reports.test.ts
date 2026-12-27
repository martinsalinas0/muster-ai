import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

let owner: Session;
let other: Session;

const get = (s: Session, query: Record<string, string> = {}) =>
  request(app).get('/reports/profit').query({ from: '2026-01-01', to: '2026-03-31', timeZone: 'America/Chicago', ...query }).set(bearer(s));

async function job(company_id: string, customer_id: string, title: string, amount_cents: number | null, completed_at: string, costs: number[] = [], status = 'completed') {
  const job_id = await insertRow('jobs', { company_id, customer_id, title, amount_cents, status, completed_at: status === 'completed' ? completed_at : null });
  for (const amount of costs) await insertRow('job_costs', { company_id, job_id, kind: 'part', amount_cents: amount, updated_by_name: 'x' });
}

beforeAll(async () => {
  owner = await registerCompany('rep-a');
  other = await registerCompany('rep-b');
  const ann = await insertRow('customers', { company_id: owner.companyId, first_name: 'Ann', last_name: 'Good' });
  const bob = await insertRow('customers', { company_id: owner.companyId, first_name: 'Bob', last_name: 'Bad' });
  const add = (customer: string, ...rest: [string, number | null, string, number[]?, string?]) => job(owner.companyId, customer, ...rest);
  await add(ann, 'Big', 100_000, '2026-01-15T12:00:00Z', [20_000, 10_000]);
  await add(ann, 'No costs', 5_000, '2026-01-20T12:00:00Z');
  await add(bob, 'Lost', 10_000, '2026-03-10T12:00:00Z', [25_000]);
  // Still March 31 in Chicago, and already April there.
  await add(bob, 'Last evening', 1_000, '2026-04-01T04:59:00Z', [400]);
  await add(bob, 'Too late', 1_000, '2026-04-01T05:00:00Z');
  await add(ann, 'Too early', 1_000, '2026-01-01T05:59:00Z');
  await add(ann, 'No price', null, '2026-02-02T12:00:00Z', [700]);
  await add(ann, 'Not done', 9_000, '', [1], 'scheduled');
  const theirs = await insertRow('customers', { company_id: other.companyId, business_name: 'Theirs' });
  await job(other.companyId, theirs, 'Theirs', 7_000_000, '2026-01-15T12:00:00Z');
});

describe('GET /reports/profit', () => {
  it('adds up completed jobs with a price, by month, job, and customer', async () => {
    const res = await get(owner);
    expect(res.status, res.text).toBe(200);
    const { totals, months, jobs, customers } = res.body.data;
    expect(totals).toEqual({ jobs: 4, priceCents: 116_000, costCents: 55_400, profitCents: 60_600, withoutPrice: 1, withoutCosts: 1 });
    expect(months).toEqual([
      { month: '2026-01', jobs: 2, priceCents: 105_000, costCents: 30_000, profitCents: 75_000 },
      { month: '2026-02', jobs: 0, priceCents: 0, costCents: 0, profitCents: 0 },
      { month: '2026-03', jobs: 2, priceCents: 11_000, costCents: 25_400, profitCents: -14_400 },
    ]);
    expect(jobs.best.map((j: { title: string }) => j.title)).toEqual(['Big', 'No costs', 'Last evening']);
    expect(jobs.worst).toEqual([
      { id: expect.any(String), title: 'Lost', customerName: 'Bob Bad', priceCents: 10_000, costCents: 25_000, profitCents: -15_000 },
    ]);
    expect(customers.best).toEqual([{ id: expect.any(String), name: 'Ann Good', jobs: 2, priceCents: 105_000, costCents: 30_000, profitCents: 75_000 }]);
    expect(customers.worst).toMatchObject([{ name: 'Bob Bad', profitCents: -14_400 }]);
  });

  it('starts at zero, and starts in the middle of a month', async () => {
    const { totals, months } = (await get(owner, { from: '2025-01-15', to: '2025-02-01' })).body.data;
    expect(totals).toEqual({ jobs: 0, priceCents: 0, costCents: 0, profitCents: 0, withoutPrice: 0, withoutCosts: 0 });
    expect(months.map((m: { month: string }) => m.month)).toEqual(['2025-01', '2025-02']);
    expect((await get(owner, { from: '2026-01-16', to: '2026-01-31' })).body.data.totals.jobs).toBe(1);
  });

  it('is only for owners and admins, and only about their company', async () => {
    const admin = await createUserAndLogin(owner.companyId, 'admin');
    expect((await get(admin)).status).toBe(200);
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      expect((await get(await createUserAndLogin(owner.companyId, role))).status).toBe(403);
    }
    expect((await request(app).get('/reports/profit')).status).toBe(401);
    const theirs = (await get(other)).body.data;
    expect(theirs.totals.priceCents).toBe(7_000_000);
    expect(JSON.stringify(theirs)).not.toContain('Ann');
  });

  it('refuses dates that make no sense', async () => {
    const bad: Record<string, string>[] = [{ from: '2026-04-01' }, { from: '2020-01-01' }, { to: 'x' }, { timeZone: 'nowhere' }, { company_id: 'x' }];
    for (const query of bad) expect((await get(owner, query)).status).toBe(400);
  });
});
