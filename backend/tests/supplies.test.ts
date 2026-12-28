import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Person = Session & { profileId: string | null };
const MISSING = '00000000-0000-4000-8000-000000000000';
const zone = 'America/Chicago';

let owner: Session;
let admin: Person;
let employee: Person;
let contractor: Person;
let customer: Person;
let ownerB: Session;

beforeAll(async () => {
  owner = await registerCompany('supply-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('supply-b');
});

const makeJob = (extra: Record<string, unknown> = {}, s: Session = owner, customerId = customer.profileId) =>
  insertRow('jobs', { company_id: s.companyId, customer_id: customerId, title: 'Job', ...extra });
const call = (s: Session, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) =>
  request(app)[method](path).set(bearer(s)).send(body);
const add = async (jobId: string, name: string, quantity = 1, s: Session = owner) => {
  const res = await call(s, 'post', `/jobs/${jobId}/supplies`, { name, quantity });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data;
};
const onJob = async (jobId: string) => (await call(owner, 'get', `/jobs/${jobId}/supplies`)).body.data.items;
const got = (s: Session, ids: unknown, isGot: unknown = true) => call(s, 'put', '/supplies/got', { ids, isGot } as object);
const names = async (s: Session, query: Record<string, string> = {}) => {
  const res = await call(s, 'get', `/supplies?${new URLSearchParams({ timeZone: zone, pageSize: '100', ...query })}`);
  expect(res.status).toBe(200);
  expect(res.body.data.pagination.total).toBe(res.body.data.items.length);
  return res.body.data.items.map((i: { name: string }) => i.name);
};

describe('what a job needs', () => {
  it('is added, changed, ticked, and removed by staff', async () => {
    const jobId = await makeJob();
    const filter = await add(jobId, ' Filter ', 2, employee);
    expect(filter).toEqual({ id: expect.any(String), jobId, name: 'Filter', quantity: 2, gotAt: null, gotByName: null });
    const valve = (await call(admin, 'post', `/jobs/${jobId}/supplies`, { name: 'Valve' })).body.data;
    expect(valve.quantity).toBe(1);
    expect((await call(employee, 'patch', `/jobs/${jobId}/supplies/${filter.id}`, { quantity: 3 })).body.data).toMatchObject({ name: 'Filter', quantity: 3 });

    expect((await got(employee, [filter.id, valve.id, valve.id])).body.data).toEqual({ ids: [filter.id, valve.id], isGot: true });
    const ticked = await onJob(jobId);
    expect(ticked).toEqual([expect.objectContaining({ name: 'Filter', gotByName: 'Test employee' }), expect.objectContaining({ name: 'Valve', gotByName: 'Test employee' })]);
    await got(owner, [filter.id]);
    expect(await onJob(jobId)).toEqual(ticked);
    await got(owner, [filter.id], false);
    expect((await onJob(jobId))[0]).toMatchObject({ gotAt: null, gotByName: null });

    expect((await call(employee, 'delete', `/jobs/${jobId}/supplies/${valve.id}`)).body.data).toEqual({ id: valve.id, deleted: true });
    expect((await call(employee, 'delete', `/jobs/${jobId}/supplies/${valve.id}`)).status).toBe(404);
    expect(await onJob(jobId)).toHaveLength(1);
  });

  it('is hidden from contractors and customers', async () => {
    const jobId = await makeJob({ contractor_id: contractor.profileId });
    const { id } = await add(jobId, 'Filter');
    for (const s of [contractor, customer]) {
      expect((await call(s, 'get', '/supplies')).status).toBe(403);
      expect((await got(s, [id])).status).toBe(403);
      expect((await call(s, 'get', `/jobs/${jobId}/supplies`)).status).toBe(403);
      expect((await call(s, 'post', `/jobs/${jobId}/supplies`, { name: 'x' })).status).toBe(403);
      expect((await call(s, 'patch', `/jobs/${jobId}/supplies/${id}`, { name: 'x' })).status).toBe(403);
      expect((await call(s, 'delete', `/jobs/${jobId}/supplies/${id}`)).status).toBe(403);
    }
    expect((await request(app).get('/supplies')).status).toBe(401);
  });

  it('validates input', async () => {
    const jobId = await makeJob();
    const { id } = await add(jobId, 'Filter');
    const path = `/jobs/${jobId}/supplies`;
    for (const body of [{}, { name: ' ' }, { name: 'x'.repeat(201) }, { name: 'x', quantity: 0 }, { name: 'x', quantity: 1.5 }, { name: 'x', quantity: 10_000 }, { name: 'x', companyId: MISSING }]) {
      expect((await call(owner, 'post', path, body)).status).toBe(400);
    }
    for (const body of [{}, { name: null }, { isGot: true }]) expect((await call(owner, 'patch', `${path}/${id}`, body)).status).toBe(400);
    for (const ids of [[], ['x'], undefined]) expect((await got(owner, ids)).status).toBe(400);
    expect((await got(owner, [id], 'yes')).status).toBe(400);
    for (const query of ['from=2027-02-30', 'from=2027-02-02&to=2027-02-01', 'hasDate=maybe', 'timeZone=Nowhere']) {
      expect((await call(owner, 'get', `/supplies?${query}`)).status).toBe(400);
    }
    expect((await call(owner, 'post', `/jobs/${MISSING}/supplies`, { name: 'x' })).status).toBe(404);
    expect((await call(owner, 'get', `/jobs/${MISSING}/supplies`)).status).toBe(404);
    expect((await call(owner, 'patch', `/jobs/${await makeJob()}/supplies/${id}`, { name: 'x' })).status).toBe(404);
  });

  it('has room for 100', async () => {
    const jobId = await makeJob();
    await Promise.all(Array.from({ length: 100 }, (_, i) => add(jobId, `Part ${i}`)));
    expect((await call(owner, 'post', `/jobs/${jobId}/supplies`, { name: 'One more' })).status).toBe(409);
  });
});

describe('the shopping list', () => {
  it('holds what open jobs need, by the day of the job', async () => {
    const s = await registerCompany('supply-list');
    const customerId = await insertRow('customers', { company_id: s.companyId, business_name: 'Bakery' });
    const put = async (name: string, extra: Record<string, unknown>) => {
      const jobId = await makeJob({ title: `Job ${name}`, ...extra }, s, customerId);
      await add(jobId, name, 1, s);
    };
    // Midnight in Chicago is 6:00 in UTC.
    await put('no date', {});
    await put('next', { scheduled_start: '2027-01-11T06:00:00Z' });
    await put('sunday night', { scheduled_start: '2027-01-11T05:59:00Z' });
    await put('late', { scheduled_start: '2026-12-01T15:00:00Z', status: 'in_progress' });
    await put('done', { scheduled_start: '2027-01-10T15:00:00Z', status: 'completed' });
    await put('cancelled', { scheduled_start: '2027-01-10T15:00:00Z', status: 'cancelled' });

    expect(await names(s)).toEqual(['late', 'sunday night', 'next', 'no date']);
    expect(await names(s, { to: '2027-01-10' })).toEqual(['late', 'sunday night']);
    expect(await names(s, { from: '2027-01-11', to: '2027-01-17' })).toEqual(['next']);
    expect(await names(s, { hasDate: 'false' })).toEqual(['no date']);
    expect(await names(s, { hasDate: 'true' })).toEqual(['late', 'sunday night', 'next']);

    const page = (await call(s, 'get', '/supplies?page=2&pageSize=3')).body.data;
    expect(page.pagination).toEqual({ page: 2, pageSize: 3, total: 4, totalPages: 2 });
    expect(page.items).toEqual([expect.objectContaining({ jobTitle: 'Job no date', customerName: 'Bakery', scheduledStart: null })]);
    expect(JSON.stringify(page)).not.toMatch(/cents|price/i);
  });

  it('starts over for the next visit of a repeating job', async () => {
    const jobId = await makeJob({
      status: 'scheduled', scheduled_start: '2026-12-01T15:00:00Z', repeat_every: 1, repeat_unit: 'month', repeat_time_zone: 'UTC',
    });
    const { id } = await add(jobId, 'Filter', 2);
    await add(jobId, 'Tape');
    await got(owner, [id]);
    const { nextJobId } = (await call(owner, 'patch', `/jobs/${jobId}`, { status: 'completed' })).body.data;
    expect(await onJob(nextJobId)).toEqual([
      expect.objectContaining({ name: 'Filter', quantity: 2, gotAt: null }),
      expect.objectContaining({ name: 'Tape', gotAt: null }),
    ]);
  });

  it('goes with the job', async () => {
    const jobId = await makeJob();
    const total = async () => (await call(owner, 'get', '/supplies')).body.data.pagination.total;
    const before = await total();
    await add(jobId, 'Goes with it');
    expect(await total()).toBe(before + 1);
    expect((await call(owner, 'delete', `/jobs/${jobId}`)).status).toBe(200);
    expect(await total()).toBe(before);
  });
});

it("is out of another company's reach", async () => {
  const jobId = await makeJob();
  const supply = await add(jobId, 'Ours');
  const customerB = await insertRow('customers', { company_id: ownerB.companyId, business_name: 'B' });
  const theirs = await add(await makeJob({}, ownerB, customerB), 'Theirs', 1, ownerB);
  const path = `/jobs/${jobId}/supplies`;
  expect((await call(ownerB, 'get', path)).status).toBe(404);
  expect((await call(ownerB, 'post', path, { name: 'x' })).status).toBe(404);
  expect((await call(ownerB, 'patch', `${path}/${supply.id}`, { name: 'x' })).status).toBe(404);
  expect((await call(ownerB, 'delete', `${path}/${supply.id}`)).status).toBe(404);
  for (const ids of [[theirs.id, supply.id], [theirs.id, MISSING]]) {
    const res = await got(ownerB, ids);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_REFERENCE');
  }
  expect(await names(ownerB)).toEqual(['Theirs']);
  // Neither was ticked.
  expect((await onJob(jobId))[0]).toEqual(supply);
  expect((await call(ownerB, 'get', '/supplies')).body.data.items[0].gotAt).toBeNull();
});
