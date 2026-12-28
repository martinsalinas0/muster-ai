import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;

beforeAll(async () => {
  owner = await registerCompany('cost-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('cost-b');
});

const newJob = (amount_cents: number | null = 50_000) =>
  insertRow('jobs', {
    company_id: owner.companyId, customer_id: customer.profileId, contractor_id: contractor.profileId, title: 'Panel', amount_cents,
  });
const list = (s: Session, job: string, query = '') => request(app).get(`/jobs/${job}/costs${query}`).set(bearer(s));
const add = (s: Session, job: string, body: Record<string, unknown> = {}) =>
  request(app).post(`/jobs/${job}/costs`).set(bearer(s)).send({ kind: 'part', description: 'Breaker', amountCents: 1500, ...body });
const patch = (s: Session, job: string, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/jobs/${job}/costs/${id}`).set(bearer(s)).send(body);
const remove = (s: Session, job: string, id: string) => request(app).delete(`/jobs/${job}/costs/${id}`).set(bearer(s));

describe('job costs', () => {
  it('adds, changes, and deletes them, and works out the profit', async () => {
    const job = await newJob();
    expect((await list(owner, job)).body.data).toMatchObject({ items: [], totals: { priceCents: 50_000, costCents: 0, profitCents: 50_000 } });
    const first = await add(owner, job);
    expect(first.status).toBe(201);
    expect(first.body.data).toEqual({
      id: expect.any(String), kind: 'part', description: 'Breaker', amountCents: 1500, updatedByName: 'cost-a Owner',
      contractorId: null, contractorName: null, paidOn: null,
      createdAt: expect.any(String), updatedAt: expect.any(String),
    });
    await add(admin, job, { kind: 'contractor', description: '', amountCents: 60_000 });
    const { items, totals, pagination } = (await list(admin, job, '?pageSize=1')).body.data;
    expect(items).toHaveLength(1);
    // The totals cover every page.
    expect(totals).toEqual({ priceCents: 50_000, costCents: 61_500, profitCents: -11_500 });
    expect(pagination.total).toBe(2);
    const { id } = first.body.data;
    expect((await patch(admin, job, id, { amountCents: 2000 })).body.data).toMatchObject({ amountCents: 2000, description: 'Breaker', updatedByName: 'Test admin' });
    expect((await remove(owner, job, id)).body.data).toEqual({ id, deleted: true });
    expect((await remove(owner, job, id)).status).toBe(404);
    expect((await list(owner, job)).body.data.totals.costCents).toBe(60_000);
  });

  it('has no profit without a price, and adds up beyond 32 bits', async () => {
    const job = await newJob(null);
    for (let i = 0; i < 2; i++) await add(owner, job, { amountCents: 2_147_483_647 });
    expect((await list(owner, job)).body.data.totals).toEqual({ priceCents: null, costCents: 4_294_967_294, profitCents: null });
  });

  it('is never shown to anyone but owners and admins', async () => {
    const job = await newJob();
    const { id } = (await add(owner, job, { description: 'SECRET-COST', amountCents: 987_654 })).body.data;
    for (const who of [employee, contractor, customer]) {
      const answers = [await list(who, job), await add(who, job), await patch(who, job, id, { amountCents: 1 }), await remove(who, job, id)];
      expect(answers.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    }
    expect((await request(app).get(`/jobs/${job}/costs`)).status).toBe(401);
    const seen = [
      await request(app).get(`/jobs/${job}`).set(bearer(employee)),
      await request(app).get(`/jobs/${job}/history`).set(bearer(employee)),
      await request(app).get('/jobs').set(bearer(contractor)),
    ];
    for (const { status, body } of seen) {
      expect(status).toBe(200);
      expect(JSON.stringify(body)).not.toMatch(/SECRET-COST|987654|costs?Cents|profit/i);
    }
  });

  it('answers another company as if there were nothing', async () => {
    const job = await newJob();
    const { id } = (await add(owner, job)).body.data;
    const missing = '00000000-0000-4000-8000-000000000000';
    const tries: [string, (j: string, c: string) => Promise<request.Response>][] = [
      ['read', async (j) => list(other, j)],
      ['add', async (j) => add(other, j)],
      ['update', async (j, c) => patch(other, j, c, { amountCents: 1 })],
      ['delete', async (j, c) => remove(other, j, c)],
    ];
    for (const [name, attempt] of tries) {
      const [foreign, absent] = [await attempt(job, id), await attempt(missing, missing)];
      expect([name, foreign.status]).toEqual([name, 404]);
      expect(foreign.body).toEqual(absent.body);
    }
    // Nor through another job of the same company.
    expect((await patch(owner, await newJob(), id, { amountCents: 1 })).status).toBe(404);
    expect((await list(owner, job)).body.data.totals.costCents).toBe(1500);
  });

  it('refuses what makes no sense', async () => {
    const job = await newJob();
    for (const body of [{ amountCents: 0 }, { amountCents: -5 }, { amountCents: 1.5 }, { amountCents: 2_147_483_648 }, { kind: 'labor' }, { company_id: other.companyId }]) {
      expect((await add(owner, job, body)).status, JSON.stringify(body)).toBe(400);
    }
    const { id } = (await add(owner, job)).body.data;
    expect((await patch(owner, job, id, {})).status).toBe(400);
  });

  it('stops at 100, and goes away with the job', async () => {
    const job = await newJob();
    await pool.query(
      `INSERT INTO job_costs (company_id, job_id, kind, amount_cents, updated_by_name) SELECT $1, $2, 'other', 1, 'x' FROM generate_series(1, 99)`,
      [owner.companyId, job],
    );
    const both = await Promise.all([add(owner, job), add(owner, job)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await request(app).delete(`/jobs/${job}`).set(bearer(owner))).status).toBe(200);
    expect((await pool.query('SELECT 1 FROM job_costs WHERE job_id = $1', [job])).rowCount).toBe(0);
  });
});
