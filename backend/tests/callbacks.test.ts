import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Person = Session & { profileId: string | null };
const MISSING = '00000000-0000-4000-8000-000000000000';

let owner: Session;
let employee: Person;
let contractor: Person;
let customer: Person;
let ownerB: Session;

beforeAll(async () => {
  owner = await registerCompany('back-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('back-b');
});

const call = (s: Session, method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object) =>
  request(app)[method](path).set(bearer(s)).send(body);
const makeJob = (extra: Record<string, unknown> = {}, s: Session = owner, customerId = customer.profileId) =>
  insertRow('jobs', { company_id: s.companyId, customer_id: customerId, title: 'Leak', status: 'completed', completed_at: '2027-01-05T15:00:00Z', ...extra });
const create = (s: Session, callbackOfId: unknown, extra: object = {}) =>
  call(s, 'post', '/jobs', { customerId: customer.profileId, title: 'Leak again', callbackOfId, ...extra });
const patch = (id: string, body: object, s: Session = owner) => call(s, 'patch', `/jobs/${id}`, body);

describe('a callback', () => {
  it('points at the first job, and is listed with it', async () => {
    const first = await makeJob();
    const made = await create(employee, first);
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ callbackOfId: first, callbackOfTitle: 'Leak' });
    const listed = (await call(employee, 'get', `/jobs?callbackOfId=${first}`)).body.data.items;
    expect(listed.map((j: { id: string }) => j.id)).toEqual([made.body.data.id]);
  });

  it('can be set and taken away later, and the history says so', async () => {
    const first = await makeJob({ title: 'Boiler' });
    const id = await makeJob();
    expect((await patch(id, { callbackOfId: first })).body.data.callbackOfTitle).toBe('Boiler');
    // Saying the same again changes nothing.
    expect((await patch(id, { callbackOfId: first })).status).toBe(200);
    expect((await patch(id, { callbackOfId: null })).body.data).toMatchObject({ callbackOfId: null, callbackOfTitle: null });
    const { items } = (await call(owner, 'get', `/jobs/${id}/history`)).body.data;
    expect(items.map((i: { changes: unknown }) => i.changes)).toEqual([
      [{ field: 'callbackOf', from: 'Boiler', to: null }],
      [{ field: 'callbackOf', from: null, to: 'Boiler' }],
    ]);
  });

  it('never makes a chain or a circle', async () => {
    const first = await makeJob();
    const second = (await create(owner, first)).body.data.id;
    expect((await create(owner, second)).status).toBe(409);
    expect((await patch(first, { callbackOfId: second })).status).toBe(409);
    expect((await patch(first, { callbackOfId: await makeJob() })).status).toBe(409);
    expect((await patch(second, { callbackOfId: second })).status).toBe(409);
  });

  it('stays with one customer', async () => {
    const someone = await insertRow('customers', { company_id: owner.companyId, business_name: 'Someone' });
    const first = await makeJob();
    expect((await create(owner, first, { customerId: someone })).status).toBe(409);
    const id = (await create(owner, first)).body.data.id;
    expect((await patch(first, { customerId: someone })).status).toBe(409);
    expect((await patch(id, { customerId: someone, callbackOfId: first })).status).toBe(409);
    expect((await patch(id, { customerId: someone })).body.data).toMatchObject({ customerId: someone, callbackOfId: null });
    // With nothing left pointing at it, the first one can move too.
    expect((await patch(first, { customerId: someone })).status).toBe(200);
  });

  it('outlives the first job, and the next visit of a repeating one is not a callback', async () => {
    const first = await makeJob();
    const id = (await create(owner, first, { scheduledStart: '2027-01-08T15:00:00Z', repeat: { every: 1, unit: 'month', timeZone: 'UTC' } })).body.data.id;
    const { nextJobId, callbackOfId } = (await patch(id, { status: 'completed' })).body.data;
    expect(callbackOfId).toBe(first);
    expect((await call(owner, 'get', `/jobs/${nextJobId}`)).body.data.callbackOfId).toBeNull();
    expect((await call(owner, 'delete', `/jobs/${first}`)).status).toBe(200);
    expect((await call(owner, 'get', `/jobs/${id}`)).body.data).toMatchObject({ callbackOfId: null, callbackOfTitle: null });
  });

  it('is only told to staff', async () => {
    const first = await makeJob({ title: 'SECRET-FIRST' });
    const id = (await create(owner, first, { contractorId: contractor.profileId })).body.data.id;
    for (const s of [contractor, customer]) {
      const res = await call(s, 'get', `/jobs/${id}`);
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toMatch(/callback|SECRET-FIRST/i);
      expect((await call(s, 'get', `/jobs?callbackOfId=${first}`)).status).toBe(403);
      expect((await call(s, 'get', '/reports/callbacks?from=2027-01-01&to=2027-01-31')).status).toBe(403);
    }
    expect((await patch(id, { callbackOfId: null }, contractor)).status).toBe(400);
    expect((await call(employee, 'get', '/reports/callbacks?from=2027-01-01&to=2027-01-31')).status).toBe(403);
  });
});

it("is out of another company's reach", async () => {
  const first = await makeJob();
  await create(owner, first);
  const customerB = await insertRow('customers', { company_id: ownerB.companyId, business_name: 'B' });
  const jobB = await makeJob({}, ownerB, customerB);
  for (const attempt of [
    (id: string) => create(ownerB, id, { customerId: customerB }),
    (id: string) => patch(jobB, { callbackOfId: id }, ownerB),
  ]) {
    const [foreign, absent] = [await attempt(first), await attempt(MISSING)];
    expect(foreign.status).toBe(422);
    expect(foreign.body).toEqual(absent.body);
  }
  expect((await call(ownerB, 'get', `/jobs?callbackOfId=${first}`)).body.data.items).toEqual([]);
  const report = (await call(ownerB, 'get', '/reports/callbacks?from=2027-01-01&to=2027-01-31')).body.data;
  expect(report.totals).toMatchObject({ jobs: 1, calledBack: 0, callbacks: 0 });
});

it('reports how often work had to be put right, and what it cost', async () => {
  const s = await registerCompany('back-report');
  const customerId = await insertRow('customers', { company_id: s.companyId, business_name: 'Bakery' });
  const person = async (table: 'employees' | 'contractors', name: string) =>
    insertRow(table, { company_id: s.companyId, first_name: name, ...(table === 'contractors' && { email: `${name}@back.test` }) });
  const contractorId = await person('contractors', 'Cole');
  const job = (extra: Record<string, unknown>) => makeJob(extra, s, customerId);
  const spent = (jobId: string, amount: number) =>
    insertRow('job_costs', { company_id: s.companyId, job_id: jobId, kind: 'part', amount_cents: amount, updated_by_name: 'x' });

  const first = await job({ title: 'Roof', contractor_id: contractorId });
  await insertRow('job_crew', { company_id: s.companyId, job_id: first, contractor_id: contractorId, position: 1 });
  await job({ contractor_id: contractorId, completed_at: '2027-02-10T15:00:00Z' });
  // Midnight in Chicago is 6:00 in UTC, so this one is still in January, and that one in March.
  await job({ completed_at: '2027-02-01T05:59:00Z' });
  await job({ completed_at: '2027-03-01T06:00:00Z' });
  const visit = await job({ callback_of: first, completed_at: '2027-04-01T15:00:00Z', amount_cents: 500 });
  await job({ callback_of: first, status: 'scheduled', completed_at: null });
  await job({ callback_of: first, status: 'cancelled', completed_at: null });
  await spent(first, 9999);
  await spent(visit, 1000);
  await spent(visit, 250);

  const res = await call(s, 'get', '/reports/callbacks?from=2027-01-01&to=2027-02-28&timeZone=America/Chicago');
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.data).toEqual({
    totals: { jobs: 3, calledBack: 1, callbacks: 2, priceCents: 500, costCents: 1250 },
    months: [{ month: '2027-01', jobs: 2, calledBack: 1 }, { month: '2027-02', jobs: 1, calledBack: 0 }],
    employees: [],
    contractors: [{ id: contractorId, name: 'Cole', jobs: 2, calledBack: 1 }],
    jobs: [{ id: first, title: 'Roof', customerName: 'Bakery', completedAt: '2027-01-05T15:00:00.000Z', callbacks: 2, costCents: 1250 }],
  });
  expect((await call(s, 'get', '/reports/callbacks?from=2027-02-01&to=2027-01-01')).status).toBe(400);
});
