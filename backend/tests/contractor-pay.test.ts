import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Person = Session & { profileId: string | null };
const MISSING = '00000000-0000-4000-8000-000000000000';

let owner: Session;
let admin: Person;
let employee: Person;
let contractor: Person;
let mate: Person;
let customer: Person;
let ownerB: Session;

beforeAll(async () => {
  owner = await registerCompany('pay-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  mate = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('pay-b');
});

const call = (s: Session, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) =>
  request(app)[method](path).set(bearer(s)).send(body);
const makeJob = (extra: Record<string, unknown> = {}) =>
  insertRow('jobs', {
    company_id: owner.companyId, customer_id: customer.profileId, contractor_id: contractor.profileId, title: 'Panel',
    status: 'completed', completed_at: '2027-01-05T15:00:00Z', ...extra,
  });
const cost = (jobId: string, body: object = {}) =>
  call(owner, 'post', `/jobs/${jobId}/costs`, { kind: 'contractor', amountCents: 20_000, contractorId: contractor.profileId, ...body });
const pay = async (jobId: string, body: object = {}): Promise<string> => {
  const res = await cost(jobId, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id;
};
const setPaid = (s: Session, ids: unknown, paidOn: unknown = '2027-01-10') => call(s, 'put', '/contractor-pay/paid', { ids, paidOn } as object);
const list = async (s: Session, state: string, query = '') => {
  const res = await call(s, 'get', `${s === contractor || s === mate ? '/my/pay' : '/contractor-pay'}?state=${state}&pageSize=100${query}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data;
};
const ids = async (s: Session, state: string, query = '') => (await list(s, state, query)).items.map((p: { id: string }) => p.id);

describe('what a contractor is owed', () => {
  it('is a cost of the job, owed once the job is done, and then paid', async () => {
    const jobId = await makeJob({ status: 'scheduled', completed_at: null, amount_cents: 50_000 });
    const id = await pay(jobId, { description: 'Agreed by phone' });
    expect(await ids(owner, 'upcoming')).toContain(id);
    expect(await ids(owner, 'owed')).not.toContain(id);
    const costs = (await call(owner, 'get', `/jobs/${jobId}/costs`)).body.data;
    expect(costs.totals).toEqual({ priceCents: 50_000, costCents: 20_000, profitCents: 30_000 });
    expect(costs.items[0]).toMatchObject({ contractorId: contractor.profileId, contractorName: 'Test contractor', paidOn: null });

    await call(owner, 'patch', `/jobs/${jobId}`, { status: 'completed' });
    const owed = (await list(admin, 'owed')).items.find((p: { id: string }) => p.id === id);
    expect(owed).toEqual({
      id, contractorId: contractor.profileId, contractorName: 'Test contractor', jobId, jobTitle: 'Panel', jobStatus: 'completed',
      completedAt: expect.any(String), customerName: 'Test customer', description: 'Agreed by phone', amountCents: 20_000, paidOn: null,
    });

    expect((await setPaid(admin, [id, id])).body.data).toEqual({ ids: [id], paidOn: '2027-01-10' });
    expect(await ids(owner, 'owed')).not.toContain(id);
    expect(await ids(owner, 'paid', '&from=2027-01-10&to=2027-01-10')).toEqual([id]);
    expect(await ids(owner, 'paid', '&from=2027-01-11')).not.toContain(id);
    expect(await ids(owner, 'paid', '&to=2027-01-09')).not.toContain(id);
    expect((await call(owner, 'get', `/jobs/${jobId}/costs`)).body.data.totals.profitCents).toBe(30_000);

    // Not twice, and what was paid stays as it was.
    expect((await setPaid(owner, [id])).status).toBe(409);
    expect((await call(owner, 'patch', `/jobs/${jobId}/costs/${id}`, { amountCents: 1 })).status).toBe(409);
    expect((await call(owner, 'delete', `/jobs/${jobId}/costs/${id}`)).status).toBe(409);
    expect((await setPaid(owner, [id], null)).status).toBe(200);
    expect((await call(owner, 'patch', `/jobs/${jobId}/costs/${id}`, { amountCents: 25_000 })).body.data.amountCents).toBe(25_000);
    expect((await call(owner, 'delete', `/jobs/${jobId}/costs/${id}`)).status).toBe(200);
  });

  it('is paid only once when two people do it together', async () => {
    const id = await pay(await makeJob());
    const both = await Promise.all([setPaid(owner, [id]), setPaid(admin, [id], '2027-01-11')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('adds up every page, for one contractor or all', async () => {
    const jobId = await makeJob();
    await call(owner, 'patch', `/jobs/${jobId}`, { crew: [{ kind: 'contractor', id: mate.profileId }] });
    const first = await pay(jobId, { contractorId: mate.profileId, amountCents: 100 });
    const second = await pay(jobId, { contractorId: mate.profileId, amountCents: 50 });
    const page = (await call(owner, 'get', `/contractor-pay?state=owed&contractorId=${mate.profileId}&pageSize=1`)).body.data;
    expect(page).toMatchObject({ totalCents: 150, pagination: { total: 2 } });
    expect(page.items).toHaveLength(1);
    expect((await ids(mate, 'owed')).sort()).toEqual([first, second].sort());
  });

  it('shows a contractor only their own, without what is internal', async () => {
    const jobId = await makeJob();
    const mine = await pay(jobId, { description: 'SECRET-NOTE' });
    await call(owner, 'post', `/jobs/${jobId}/costs`, { kind: 'contractor', amountCents: 777, description: 'Names nobody' });
    const { items } = await list(contractor, 'owed');
    expect(items.find((p: { id: string }) => p.id === mine)).toEqual({
      id: mine, jobId, jobTitle: 'Panel', jobStatus: 'completed', completedAt: '2027-01-05T15:00:00.000Z', amountCents: 20_000, paidOn: null,
    });
    expect(JSON.stringify(items)).not.toMatch(/SECRET-NOTE|"amountCents":777|customer/i);
    expect(await ids(mate, 'owed')).not.toContain(mine);
    // Taken off the job, they are still owed, but cannot open it.
    await call(owner, 'patch', `/jobs/${jobId}`, { contractorId: null });
    expect((await list(contractor, 'owed')).items.find((p: { id: string }) => p.id === mine).jobId).toBeNull();
    expect((await call(contractor, 'get', `/jobs/${jobId}`)).status).toBe(404);
  });

  it('is for owners and admins, and nobody else sees everyone', async () => {
    const id = await pay(await makeJob());
    for (const s of [employee, contractor, customer]) {
      expect((await call(s, 'get', '/contractor-pay?state=owed')).status).toBe(403);
      expect((await setPaid(s, [id])).status).toBe(403);
    }
    for (const s of [owner, admin, employee, customer]) expect((await call(s, 'get', '/my/pay?state=owed')).status).toBe(403);
    expect((await call(contractor, 'get', `/my/pay?state=owed&contractorId=${mate.profileId}`)).status).toBe(400);
    expect((await request(app).get('/contractor-pay?state=owed')).status).toBe(401);
    expect((await request(app).get('/my/pay?state=owed')).status).toBe(401);
  });

  it('needs a contractor who is on the job, and a contractor cost', async () => {
    const jobId = await makeJob();
    expect((await cost(jobId, { kind: 'part' })).status).toBe(400);
    expect((await cost(jobId, { contractorId: mate.profileId })).status).toBe(409);
    expect((await cost(jobId, { contractorId: MISSING })).status).toBe(422);
    const path = `/jobs/${jobId}/costs/${await pay(jobId)}`;
    expect((await call(owner, 'patch', path, { contractorId: mate.profileId })).status).toBe(409);
    // Another kind of cost is nobody's pay.
    expect((await call(owner, 'patch', path, { kind: 'part' })).body.data).toMatchObject({ kind: 'part', contractorId: null, contractorName: null });
    expect((await call(owner, 'patch', path, { contractorId: contractor.profileId })).status).toBe(400);
    expect((await call(owner, 'patch', path, { kind: 'contractor', contractorId: contractor.profileId })).status).toBe(200);
  });

  it('refuses what makes no sense', async () => {
    const id = await pay(await makeJob());
    for (const [some, day] of [[[], '2027-01-10'], [['x'], '2027-01-10'], [[id], '2027-02-30'], [[id], undefined], [[id], 'today']]) {
      expect((await call(owner, 'put', '/contractor-pay/paid', { ids: some, paidOn: day } as object)).status).toBe(400);
    }
    for (const query of ['', '?state=all', '?state=paid&from=2027-02-02&to=2027-02-01', '?state=owed&contractorId=x']) {
      expect((await call(owner, 'get', `/contractor-pay${query}`)).status, query).toBe(400);
    }
    const nobody = (await call(owner, 'post', `/jobs/${await makeJob()}/costs`, { kind: 'contractor', amountCents: 5 })).body.data.id;
    expect((await setPaid(owner, [id, nobody])).status).toBe(422);
    expect(await ids(owner, 'owed')).toContain(id);
  });

  it('keeps a job from being deleted once someone was paid for it', async () => {
    const jobId = await makeJob();
    const id = await pay(jobId);
    await setPaid(owner, [id]);
    expect((await call(owner, 'delete', `/jobs/${jobId}`)).status).toBe(409);
    await setPaid(owner, [id], null);
    expect((await call(owner, 'delete', `/jobs/${jobId}`)).status).toBe(200);
    expect(await ids(owner, 'owed')).not.toContain(id);
  });

  it('keeps a contractor from being deleted while they are owed', async () => {
    const leaving = await insertRow('contractors', { company_id: owner.companyId, first_name: 'Lee', email: 'lee@pay.test' });
    const jobId = await makeJob({ contractor_id: leaving });
    const id = await pay(jobId, { contractorId: leaving });
    expect((await call(owner, 'delete', `/contractors/${leaving}`)).status).toBe(409);
    await setPaid(owner, [id]);
    expect((await call(owner, 'delete', `/contractors/${leaving}`)).status).toBe(200);
    // The cost stays, and can be put right.
    const costs = (await call(owner, 'get', `/jobs/${jobId}/costs`)).body.data;
    expect(costs.items[0]).toMatchObject({ amountCents: 20_000, contractorId: null, paidOn: '2027-01-10' });
    const path = `/jobs/${jobId}/costs/${id}`;
    expect((await call(owner, 'patch', path, { amountCents: 19_000 })).body.data).toMatchObject({ amountCents: 19_000, paidOn: '2027-01-10' });
    const changed = await call(owner, 'patch', path, { kind: 'part' });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ kind: 'part', contractorId: null, paidOn: null });
    expect((await call(owner, 'delete', path)).status).toBe(200);
  });

  it('does not count as paid for someone else after the contractor is deleted', async () => {
    const leaving = await insertRow('contractors', { company_id: owner.companyId, first_name: 'Kim', email: 'kim@pay.test' });
    const jobId = await makeJob({ contractor_id: leaving });
    const id = await pay(jobId, { contractorId: leaving });
    await setPaid(owner, [id]);
    expect((await call(owner, 'delete', `/contractors/${leaving}`)).status).toBe(200);
    await call(owner, 'patch', `/jobs/${jobId}`, { contractorId: mate.profileId });
    const res = await call(owner, 'patch', `/jobs/${jobId}/costs/${id}`, { contractorId: mate.profileId });
    expect(res.body.data).toMatchObject({ contractorId: mate.profileId, paidOn: null });
    expect(await ids(mate, 'owed')).toContain(id);
  });
});

it("is out of another company's reach", async () => {
  const jobId = await makeJob();
  const id = await pay(jobId);
  expect((await list(ownerB, 'owed')).items).toEqual([]);
  expect((await list(ownerB, 'owed', `&contractorId=${contractor.profileId}`)).items).toEqual([]);
  const [foreign, absent] = [await setPaid(ownerB, [id]), await setPaid(ownerB, [MISSING])];
  expect(foreign.status).toBe(422);
  expect(foreign.body).toEqual(absent.body);
  expect(await ids(owner, 'owed')).toContain(id);

  const customerB = await insertRow('customers', { company_id: ownerB.companyId, business_name: 'B' });
  const jobB = await insertRow('jobs', { company_id: ownerB.companyId, customer_id: customerB, title: 'B' });
  const refused = async (contractorId: string | null) =>
    call(ownerB, 'post', `/jobs/${jobB}/costs`, { kind: 'contractor', amountCents: 1, contractorId });
  const [theirs, none] = [await refused(contractor.profileId), await refused(MISSING)];
  expect(theirs.status).toBe(422);
  expect(theirs.body).toEqual(none.body);
});
