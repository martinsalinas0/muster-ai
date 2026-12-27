import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let customer: Member;
let mainWorker: Member;
let second: Member;
let mainContractor: Member;
let helper: Member;
let other: Session;
let theirs: Member;

beforeAll(async () => {
  owner = await registerCompany('crew-a');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  mainWorker = await createUserAndLogin(owner.companyId, 'employee');
  second = await createUserAndLogin(owner.companyId, 'employee');
  mainContractor = await createUserAndLogin(owner.companyId, 'contractor');
  helper = await createUserAndLogin(owner.companyId, 'contractor');
  await pool.query("UPDATE employees SET first_name = 'Second', last_name = 'Worker' WHERE id = $1", [second.profileId]);
  await pool.query("UPDATE contractors SET first_name = 'Helping', last_name = 'Hand' WHERE id = $1", [helper.profileId]);
  other = await registerCompany('crew-b');
  theirs = await createUserAndLogin(other.companyId, 'employee');
});

const call = (s: Session, method: 'get' | 'post' | 'patch', path: string, body?: object) => {
  const req = request(app)[method](path).set(bearer(s));
  return body ? req.send(body) : req;
};
const employee = (m: Member) => ({ kind: 'employee', id: m.profileId });
const contractor = (m: Member) => ({ kind: 'contractor', id: m.profileId });
const make = async (body: object = {}) => {
  const res = await call(owner, 'post', '/jobs', { customerId: customer.profileId, title: 'Big job', ...body });
  expect(res.status, res.text).toBe(201);
  return res.body.data;
};
const both = () => ({ crew: [employee(second), contractor(helper)] });
const ids = (job: { crew: { id: string }[] }) => job.crew.map(({ id }) => id);

describe('the crew of a job', () => {
  it('is saved in order, replaced as a whole, and left alone by other changes', async () => {
    const job = await make({ assignedEmployeeId: mainWorker.profileId, ...both() });
    expect(job.crew).toEqual([
      { kind: 'employee', id: second.profileId, name: 'Second Worker' },
      { kind: 'contractor', id: helper.profileId, name: 'Helping Hand' },
    ]);
    const path = `/jobs/${job.id}`;
    expect((await call(second, 'patch', path, { title: 'Renamed' })).body.data.crew).toHaveLength(2);
    expect(ids((await call(owner, 'patch', path, { crew: [contractor(helper)] })).body.data)).toEqual([helper.profileId]);
    expect((await call(owner, 'patch', path, { crew: [] })).body.data.crew).toEqual([]);
    expect((await call(owner, 'get', path)).body.data.crew).toEqual([]);
  });

  it('never repeats the main employee or contractor', async () => {
    const job = await make({ contractorId: helper.profileId, ...both() });
    expect(ids(job)).toEqual([second.profileId]);
    const promoted = await call(owner, 'patch', `/jobs/${job.id}`, { assignedEmployeeId: second.profileId });
    expect(promoted.body.data).toMatchObject({ assignedEmployeeId: second.profileId, crew: [] });
  });

  it('lets a contractor in the crew see and work on the job, without learning who else is there', async () => {
    const job = await make({ contractorId: mainContractor.profileId, amountCents: 500, ...both() });
    const path = `/jobs/${job.id}`;
    const equipment = await insertRow('equipment', { company_id: owner.companyId, customer_id: customer.profileId!, name: 'Panel', updated_by_name: 'x' });
    await pool.query('INSERT INTO job_equipment (company_id, job_id, equipment_id) VALUES ($1, $2, $3)', [owner.companyId, job.id, equipment]);
    for (const who of [mainContractor, helper]) {
      const seen = await call(who, 'get', path);
      expect(seen.status).toBe(200);
      for (const hidden of ['crew', 'amountCents', 'contractorName', 'assignedEmployeeName']) expect(seen.body.data).not.toHaveProperty(hidden);
      expect(seen.text).not.toMatch(/Second Worker|Helping Hand/);
      expect((await call(who, 'get', '/jobs')).body.data.items.map((j: { id: string }) => j.id)).toContain(job.id);
      expect((await call(who, 'get', `/equipment/${equipment}`)).status).toBe(200);
      expect((await call(who, 'get', `${path}/notes`)).status).toBe(200);
    }
    expect((await call(helper, 'patch', path, { status: 'in_progress' })).status).toBe(200);
    await call(owner, 'patch', path, { crew: [] });
    expect((await call(helper, 'get', path)).status).toBe(404);
    expect((await call(helper, 'get', `/equipment/${equipment}`)).status).toBe(404);
  });

  it('shows the customer only names', async () => {
    const job = await make(both());
    expect((await call(customer, 'get', `/jobs/${job.id}`)).body.data.crew).toEqual([{ name: 'Second Worker' }, { name: 'Helping Hand' }]);
  });

  it('counts for the filters, the views, and the dashboard', async () => {
    const job = await make({ crew: [employee(second)] });
    const alone = await make();
    const list = async (query: string) => (await call(owner, 'get', `/jobs?pageSize=100&${query}`)).body.data.items.map((j: { id: string }) => j.id);
    expect(await list(`assignedEmployeeId=${second.profileId}`)).toContain(job.id);
    expect(await list(`assignedEmployeeId=${mainWorker.profileId}`)).not.toContain(job.id);
    const unassigned = await list('view=unassigned');
    expect(unassigned).toContain(alone.id);
    expect(unassigned).not.toContain(job.id);
    await call(owner, 'patch', `/jobs/${job.id}`, { scheduledStart: '2020-01-01T10:00:00Z' });
    const { needsAttention, counts } = (await call(owner, 'get', '/dashboard')).body.data;
    expect(counts.unassigned).toBe(unassigned.length);
    expect(needsAttention.find((j: { id: string }) => j.id === job.id)).toMatchObject({ isUnassigned: false, crew: [{ name: 'Second Worker' }] });
  });

  it('is in the history, by name', async () => {
    const job = await make({ crew: [employee(second)] });
    await call(owner, 'patch', `/jobs/${job.id}`, both());
    await call(owner, 'patch', `/jobs/${job.id}`, both());
    await call(owner, 'patch', `/jobs/${job.id}`, { crew: [] });
    const { items } = (await call(owner, 'get', `/jobs/${job.id}/history`)).body.data;
    expect(items.map((i: { changes: unknown }) => i.changes)).toEqual([
      [{ field: 'crew', from: 'Second Worker, Helping Hand', to: null }],
      [{ field: 'crew', from: 'Second Worker', to: 'Second Worker, Helping Hand' }],
      [],
    ]);
  });

  it('goes on to the next visit, without anyone deactivated', async () => {
    const leaving = await createUserAndLogin(owner.companyId, 'employee');
    const job = await make({
      crew: [employee(leaving), contractor(helper)],
      scheduledStart: '2027-01-01T10:00:00Z',
      repeat: { every: 1, unit: 'week', timeZone: 'UTC' },
    });
    await pool.query('UPDATE employees SET is_active = false WHERE id = $1', [leaving.profileId]);
    // Someone who left stays on the jobs they had, but cannot be added to others.
    expect((await call(owner, 'patch', `/jobs/${job.id}`, { crew: [employee(leaving), contractor(helper), employee(second)] })).status).toBe(200);
    expect((await call(owner, 'post', '/jobs', { customerId: customer.profileId, title: 'x', crew: [employee(leaving)] })).status).toBe(409);
    const { nextJobId } = (await call(owner, 'patch', `/jobs/${job.id}`, { status: 'completed' })).body.data;
    expect(ids((await call(owner, 'get', `/jobs/${nextJobId}`)).body.data)).toEqual([helper.profileId, second.profileId]);
  });

  it('refuses people of another company like missing ones, and changes nothing', async () => {
    const job = await make({ crew: [employee(second)] });
    const path = `/jobs/${job.id}`;
    const foreign = await call(owner, 'patch', path, { crew: [employee(theirs)] });
    const missing = await call(owner, 'patch', path, { crew: [{ kind: 'employee', id: '00000000-0000-4000-8000-000000000000' }] });
    expect(foreign.status).toBe(422);
    expect(foreign.body).toEqual(missing.body);
    // An employee is not a contractor.
    expect((await call(owner, 'patch', path, { crew: [{ kind: 'contractor', id: second.profileId }] })).status).toBe(422);
    expect((await call(other, 'patch', path, { crew: [] })).status).toBe(404);
    expect((await call(helper, 'patch', path, { crew: [] })).status).toBeGreaterThanOrEqual(400);
    expect((await call(owner, 'patch', path, { crew: [employee(second), employee(second)] })).status).toBe(400);
    expect((await call(owner, 'patch', path, { crew: [{ ...employee(second), company_id: 'x' }] })).status).toBe(400);
    expect(ids((await call(owner, 'get', path)).body.data)).toEqual([second.profileId]);
    await expect(
      pool.query('INSERT INTO job_crew (company_id, job_id, employee_id, position) VALUES ($1, $2, $3, 9)', [owner.companyId, job.id, theirs.profileId]),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
