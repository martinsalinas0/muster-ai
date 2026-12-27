import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let neighbor: string;
let other: Session;
let foreign: { customer: string; equipment: string; job: string };

const call = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, who: Session, body?: object) =>
  request(app)[method](path).set(bearer(who)).send(body);
const heater = {
  name: 'Water heater', make: 'Acme', model: 'W1', serialNumber: 'SN9', location: 'Garage',
  installedOn: '2024-02-29', warrantyUntil: '2030-12-31', notes: 'Gate code 4411',
};
const add = async (body: object = {}, who: Session = owner) => {
  const res = await call('post', '/equipment', who, { ...heater, ...(!('jobId' in body) && { customerId: customer.profileId }), ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
};
const makeJob = async (more: object = {}) =>
  (await call('post', '/jobs', owner, { customerId: customer.profileId, contractorId: contractor.profileId, title: 'Job', ...more })).body.data.id as string;
const link = (job: string, equipmentIds: string[], who: Session = owner) => call('put', `/jobs/${job}/equipment`, who, { equipmentIds });
const idsOf = async (query: string, who: Session = owner) => {
  const { items, pagination } = (await call('get', `/equipment?pageSize=100&${query}`, who)).body.data;
  expect(pagination.total).toBe(items.length);
  return items.map((e: { id: string }) => e.id).sort();
};

beforeAll(async () => {
  [owner, other] = [await registerCompany('units'), await registerCompany('otherunits')];
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  neighbor = await insertRow('customers', { company_id: owner.companyId, first_name: 'Next', last_name: 'Door' });
  const theirs = await insertRow('customers', { company_id: other.companyId, first_name: 'Not', last_name: 'Yours' });
  foreign = {
    customer: theirs,
    equipment: await insertRow('equipment', { company_id: other.companyId, customer_id: theirs, name: 'Theirs', updated_by_name: 'X' }),
    job: await insertRow('jobs', { company_id: other.companyId, customer_id: theirs, title: 'Theirs' }),
  };
});

describe('keeping records', () => {
  it('is for owners, admins, and employees, and shows who changed one last', async () => {
    const res = await call('post', '/equipment', employee, { customerId: customer.profileId, ...heater });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ ...heater, customerId: customer.profileId, customerName: 'Test customer', isActive: true, updatedByName: 'Test employee' });
    const { id } = res.body.data;
    const changed = await call('patch', `/equipment/${id}`, admin, { model: 'W2', installedOn: null, isActive: false });
    expect(changed.body.data).toMatchObject({ make: 'Acme', model: 'W2', installedOn: null, isActive: false, updatedByName: 'Test admin' });
    expect((await call('get', `/equipment/${id}`, employee)).body.data).toEqual({ ...changed.body.data, placeId: null, placeLabel: null });
    expect((await call('delete', `/equipment/${id}`, employee)).status).toBe(403);
    expect((await call('delete', `/equipment/${id}`, admin)).status).toBe(200);
    expect((await call('get', `/equipment/${id}`, owner)).status).toBe(404);
  });

  it('refuses bad input', async () => {
    const base = { customerId: customer.profileId, name: 'A' };
    for (const body of [
      { customerId: customer.profileId }, { name: 'A' }, { ...base, jobId: await makeJob() }, { ...base, installedOn: '2025-02-29' },
      { ...base, companyId: other.companyId }, { ...base, updatedByName: 'Me' }, { ...base, name: ' ' },
    ]) expect((await call('post', '/equipment', owner, body)).status, JSON.stringify(body)).toBe(400);
    const id = await add();
    for (const body of [{}, { name: null }, { customerId: neighbor }]) {
      expect((await call('patch', `/equipment/${id}`, owner, body)).status).toBe(400);
    }
  });

  it('never reaches another company', async () => {
    const mine = await add();
    const job = await makeJob();
    for (const id of [foreign.equipment, '00000000-0000-4000-8000-000000000000']) {
      expect((await call('get', `/equipment/${id}`, owner)).status).toBe(404);
      expect((await call('patch', `/equipment/${id}`, owner, { name: 'Mine' })).status).toBe(404);
      expect((await call('delete', `/equipment/${id}`, owner)).status).toBe(404);
      const res = await link(job, [mine, id]);
      expect([res.status, res.body.error.details]).toEqual([422, { field: 'equipmentIds' }]);
    }
    expect(await idsOf(`jobId=${job}`)).toEqual([]);
    expect((await call('post', '/equipment', owner, { ...heater, customerId: foreign.customer })).status).toBe(422);
    expect((await call('post', '/equipment', owner, { ...heater, jobId: foreign.job })).status).toBe(422);
    expect((await link(foreign.job, [])).status).toBe(404);
    expect((await call('get', `/equipment?jobId=${foreign.job}`, owner)).status).toBe(404);
    expect(await idsOf(`customerId=${foreign.customer}`)).toEqual([]);
    expect(await idsOf('')).not.toContain(foreign.equipment);
    expect((await call('get', `/jobs?equipmentId=${foreign.equipment}`, owner)).body.data.items).toEqual([]);
    const crossed = 'INSERT INTO job_equipment (company_id, job_id, equipment_id) VALUES ($1, $2, $3)';
    expect(await pgErrorCode(pool.query(crossed, [owner.companyId, job, foreign.equipment]))).toBe('23503');
    expect(await pgErrorCode(insertRow('equipment', { company_id: owner.companyId, customer_id: foreign.customer, name: 'x', updated_by_name: 'x' }))).toBe('23503');
  });
});

describe('equipment on a job', () => {
  it('is chosen by owners and admins, from that customer only', async () => {
    const [a, b] = [await add(), await add()];
    const theirs = await add({ customerId: neighbor });
    const job = await makeJob();
    expect((await link(job, [a, b, a])).status).toBe(200);
    expect(await idsOf(`jobId=${job}`)).toEqual([a, b].sort());
    expect((await link(job, [theirs])).status).toBe(422);
    expect(await idsOf(`jobId=${job}`)).toEqual([a, b].sort());
    expect((await link(job, [b], admin)).status).toBe(200);
    expect(await idsOf(`jobId=${job}`)).toEqual([b]);
    for (const who of [employee, contractor, customer]) expect((await link(job, [a], who)).status).toBe(403);
    expect((await call('get', `/jobs?equipmentId=${b}`, employee)).body.data.items.map((j: { id: string }) => j.id)).toEqual([job]);
    expect((await call('delete', `/jobs/${job}`, owner)).status).toBe(200);
    expect((await call('get', `/equipment/${b}`, owner)).status).toBe(200);
  });

  it('is linked when added from the job', async () => {
    const job = await makeJob();
    const id = await add({ jobId: job }, employee);
    expect(await idsOf(`jobId=${job}`)).toEqual([id]);
    expect((await call('get', `/equipment/${id}`, owner)).body.data.customerId).toBe(customer.profileId);
  });

  it('goes on to the next visit, except what is no longer in use', async () => {
    const [kept, old] = [await add(), await add()];
    const job = await makeJob({
      scheduledStart: '2040-01-10T15:00:00Z', status: 'scheduled', repeat: { every: 1, unit: 'year', timeZone: 'America/Chicago' },
    });
    await link(job, [kept, old]);
    await call('patch', `/equipment/${old}`, owner, { isActive: false });
    const { nextJobId } = (await call('patch', `/jobs/${job}`, owner, { status: 'completed' })).body.data;
    expect(await idsOf(`jobId=${nextJobId}`)).toEqual([kept]);
    expect(await idsOf(`jobId=${job}`)).toEqual([kept, old].sort());
  });

  it('is taken off when the job moves to another customer', async () => {
    const id = await add();
    const job = await makeJob();
    await link(job, [id]);
    await call('patch', `/jobs/${job}`, owner, { title: 'Still theirs' });
    expect(await idsOf(`jobId=${job}`)).toEqual([id]);
    await call('patch', `/jobs/${job}`, owner, { customerId: neighbor });
    expect(await idsOf(`jobId=${job}`)).toEqual([]);
    expect((await call('get', `/equipment/${id}`, contractor)).status).toBe(404);
  });
});

describe('contractors', () => {
  it('see only what is linked to their jobs, without notes, until they are off the job', async () => {
    const [linked, hidden] = [await add(), await add()];
    const job = await makeJob();
    await link(job, [linked]);
    const seen = (await call('get', `/equipment/${linked}`, contractor)).body.data;
    const { notes: _, ...shared } = heater;
    expect(seen).toEqual({ id: linked, ...shared, isActive: true, updatedByName: 'units Owner', updatedAt: expect.any(String) });
    expect((await call('get', `/equipment/${hidden}`, contractor)).status).toBe(404);
    expect(await idsOf(`jobId=${job}`, contractor)).toEqual([linked]);
    const all = await idsOf('', contractor);
    expect(all).toContain(linked);
    expect(all).not.toContain(hidden);

    const elsewhere = await makeJob({ contractorId: null });
    await link(elsewhere, [linked]);
    expect((await call('get', `/equipment?jobId=${elsewhere}`, contractor)).status).toBe(404);

    await call('patch', `/jobs/${job}`, owner, { contractorId: null });
    expect((await call('get', `/equipment/${linked}`, contractor)).status).toBe(404);
    expect((await call('patch', `/equipment/${linked}`, contractor, { model: 'X' })).status).toBe(404);
    expect(await idsOf('', contractor)).not.toContain(linked);
  });

  it('add and correct equipment on their own jobs only, and never touch the notes', async () => {
    const job = await makeJob();
    const made = await call('post', '/equipment', contractor, { jobId: job, name: 'Furnace', serialNumber: 'F1' });
    expect(made.status).toBe(201);
    expect(made.body.data).not.toHaveProperty('notes');
    const { id } = made.body.data;
    expect((await call('patch', `/equipment/${id}`, contractor, { serialNumber: 'F2' })).body.data).toMatchObject({
      serialNumber: 'F2', updatedByName: 'Test contractor',
    });
    expect((await call('get', `/equipment/${id}`, owner)).body.data).toMatchObject({ customerId: customer.profileId, notes: null });
    for (const body of [{ notes: 'x' }, { isActive: false }]) {
      expect((await call('patch', `/equipment/${id}`, contractor, body)).status).toBe(400);
      expect((await call('post', '/equipment', contractor, { jobId: job, name: 'A', ...body })).status).toBe(400);
    }
    expect((await call('post', '/equipment', contractor, { customerId: customer.profileId, name: 'A' })).status).toBe(400);
    expect((await call('post', '/equipment', contractor, { jobId: await makeJob({ contractorId: null }), name: 'A' })).status).toBe(422);
    expect((await call('patch', `/equipment/${await add()}`, contractor, { name: 'A' })).status).toBe(404);
    expect((await call('delete', `/equipment/${id}`, contractor)).status).toBe(403);
  });
});

describe('customers', () => {
  it('see only their own, without notes, and change nothing', async () => {
    const mine = await add();
    const theirs = await add({ customerId: neighbor });
    const { notes: _, ...shared } = heater;
    expect((await call('get', `/equipment/${mine}`, customer)).body.data).toEqual({ id: mine, ...shared, placeLabel: 'Main address', isActive: true });
    expect((await call('get', `/equipment/${theirs}`, customer)).status).toBe(404);
    const all = await idsOf('', customer);
    expect(all).toContain(mine);
    expect(all).not.toContain(theirs);
    expect(await idsOf(`customerId=${neighbor}`, customer)).toEqual([]);
    expect((await call('post', '/equipment', customer, { customerId: customer.profileId, name: 'A' })).status).toBe(403);
    expect((await call('patch', `/equipment/${mine}`, customer, { name: 'A' })).status).toBe(403);
    expect((await call('delete', `/equipment/${mine}`, customer)).status).toBe(403);
  });

  it('take their equipment with them when deleted', async () => {
    const gone = await insertRow('customers', { company_id: owner.companyId, first_name: 'Gone', last_name: 'Soon' });
    const id = await add({ customerId: gone });
    expect((await call('delete', `/customers/${gone}`, owner)).status).toBe(200);
    expect((await call('get', `/equipment/${id}`, owner)).status).toBe(404);
  });
});
