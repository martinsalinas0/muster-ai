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
let foreignList: string;
let foreignJob: string;

const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, who: Session, body?: object) =>
  request(app)[method](path).set(bearer(who)).send(body);

let n = 0;
const makeList = async (items = ['One', 'Two'], who: Session = owner) =>
  (await call('post', '/checklists', who, { name: `List ${++n}`, items })).body.data.id as string;
const makeJob = async (more: object = {}) => {
  const res = await call('post', '/jobs', owner, {
    customerId: customer.profileId, contractorId: contractor.profileId, title: 'Job', ...more,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
};
const steps = async (jobId: string, who: Session = owner) =>
  (await call('get', `/jobs/${jobId}/checklist?pageSize=100`, who)).body.data.items as {
    id: string; text: string; doneAt: string | null; doneByName: string | null;
  }[];
const texts = async (jobId: string) => (await steps(jobId)).map((s) => s.text);

beforeAll(async () => {
  [owner, other] = [await registerCompany('lists'), await registerCompany('otherlists')];
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  foreignList = await makeList(['Theirs'], other);
  const theirCustomer = await insertRow('customers', { company_id: other.companyId, first_name: 'Not', last_name: 'Yours' });
  foreignJob = await insertRow('jobs', { company_id: other.companyId, customer_id: theirCustomer, title: 'Theirs' });
  await insertRow('job_checklist_items', { company_id: other.companyId, job_id: foreignJob, position: 1, text: 'Theirs' });
});

describe('saved checklists', () => {
  it('are created, changed, and deleted by owners and admins', async () => {
    const made = await call('post', '/checklists', admin, { name: ' Install ', items: [' Shut off water ', 'Test'] });
    expect(made.status).toBe(201);
    const { id } = made.body.data;
    expect(made.body.data).toEqual({ id, name: 'Install', items: ['Shut off water', 'Test'] });
    expect((await call('get', `/checklists/${id}`, employee)).body.data).toEqual(made.body.data);
    expect((await call('get', '/checklists', employee)).body.data.items).toContainEqual(made.body.data);
    expect((await call('patch', `/checklists/${id}`, owner, { items: ['Only'] })).body.data).toEqual({ id, name: 'Install', items: ['Only'] });
    expect((await call('post', '/checklists', owner, { name: 'INSTALL', items: ['x'] })).status).toBe(409);
    expect((await call('delete', `/checklists/${id}`, admin)).status).toBe(200);
    expect((await call('get', `/checklists/${id}`, owner)).status).toBe(404);
  });

  it('refuses bad input', async () => {
    for (const body of [
      { name: '', items: ['x'] }, { name: 'A', items: [] }, { name: 'A', items: [' '] }, { name: 'A' },
      { name: 'A', items: Array(51).fill('x') }, { name: 'A', items: ['x'.repeat(301)] },
      { name: 'A', items: ['x'], companyId: other.companyId },
    ]) expect((await call('post', '/checklists', owner, body)).status).toBe(400);
    expect((await call('patch', `/checklists/${await makeList()}`, owner, {})).status).toBe(400);
  });

  it('keeps the other roles out', async () => {
    const id = await makeList();
    for (const who of [contractor, customer]) {
      expect((await call('get', '/checklists', who)).status).toBe(403);
      expect((await call('get', `/checklists/${id}`, who)).status).toBe(403);
    }
    for (const who of [employee, contractor, customer]) {
      expect((await call('post', '/checklists', who, { name: 'A', items: ['x'] })).status).toBe(403);
      expect((await call('patch', `/checklists/${id}`, who, { name: 'A' })).status).toBe(403);
      expect((await call('delete', `/checklists/${id}`, who)).status).toBe(403);
    }
  });

  it('never reaches another company', async () => {
    expect((await call('get', `/checklists/${foreignList}`, owner)).status).toBe(404);
    expect((await call('patch', `/checklists/${foreignList}`, owner, { name: 'Mine' })).status).toBe(404);
    expect((await call('delete', `/checklists/${foreignList}`, owner)).status).toBe(404);
    const names = (await call('get', '/checklists?pageSize=100', owner)).body.data.items.map((c: { id: string }) => c.id);
    expect(names).not.toContain(foreignList);
  });
});

describe('steps on a job', () => {
  it('are copied, so changing the saved list leaves the job alone', async () => {
    const list = await makeList(['A', 'B']);
    const job = await makeJob({ checklistId: list });
    await call('patch', `/checklists/${list}`, owner, { items: ['C'] });
    expect(await texts(job)).toEqual(['A', 'B']);
    await call('delete', `/checklists/${list}`, owner);
    expect(await texts(job)).toEqual(['A', 'B']);
  });

  it('are added after the others and removed by staff', async () => {
    const job = await makeJob();
    expect((await call('post', `/jobs/${job}/checklist`, employee, { text: 'First' })).status).toBe(201);
    expect((await call('post', `/jobs/${job}/checklist`, employee, { checklistId: await makeList() })).status).toBe(201);
    expect(await texts(job)).toEqual(['First', 'One', 'Two']);
    const [first] = await steps(job);
    expect((await call('delete', `/jobs/${job}/checklist/${first!.id}`, employee)).status).toBe(200);
    expect(await texts(job)).toEqual(['One', 'Two']);
    for (const body of [{}, { text: ' ' }, { text: 'x', checklistId: foreignList }, { text: 'x', isDone: true }]) {
      expect((await call('post', `/jobs/${job}/checklist`, owner, body)).status).toBe(400);
    }
  });

  it('keep their order when two people add at once, and have a limit', async () => {
    const job = await makeJob();
    const list = await makeList(Array.from({ length: 50 }, (_, i) => `Step ${i}`));
    const added = await Promise.all([1, 2, 3].map(() => call('post', `/jobs/${job}/checklist`, owner, { checklistId: list })));
    expect(added.map((r) => r.status).sort()).toEqual([201, 201, 409]);
    expect(await texts(job)).toHaveLength(100);
    expect((await call('post', `/jobs/${job}/checklist`, owner, { text: 'x' })).status).toBe(409);
  });

  it('are ticked by staff and the contractor, keeping who was first', async () => {
    const job = await makeJob({ checklistId: await makeList() });
    const [step] = await steps(job, contractor);
    const path = `/jobs/${job}/checklist/${step!.id}`;
    const ticked = (await call('patch', path, contractor, { isDone: true })).body.data;
    expect(ticked).toEqual({ id: step!.id, text: 'One', doneAt: expect.any(String), doneByName: 'Test contractor' });
    expect((await call('patch', path, employee, { isDone: true })).body.data).toEqual(ticked);
    expect((await call('patch', path, employee, { isDone: false })).body.data).toMatchObject({ doneAt: null, doneByName: null });
    expect((await call('patch', path, employee, { isDone: true })).body.data.doneByName).toBe('Test employee');
    expect((await call('patch', path, employee, { text: 'New' })).status).toBe(400);
  });

  it('are only ticked by contractors, and only on their own jobs', async () => {
    const job = await makeJob({ checklistId: await makeList() });
    const [step] = await steps(job);
    const path = `/jobs/${job}/checklist`;
    expect((await call('post', path, contractor, { text: 'x' })).status).toBe(403);
    expect((await call('delete', `${path}/${step!.id}`, contractor)).status).toBe(403);
    await call('patch', `/jobs/${job}`, owner, { contractorId: null });
    expect((await call('get', path, contractor)).status).toBe(404);
    expect((await call('patch', `${path}/${step!.id}`, contractor, { isDone: true })).status).toBe(404);
  });

  it('are never shown to customers', async () => {
    const job = await makeJob({ checklistId: await makeList() });
    const [step] = await steps(job);
    expect((await call('get', `/jobs/${job}/checklist`, customer)).status).toBe(403);
    expect((await call('patch', `/jobs/${job}/checklist/${step!.id}`, customer, { isDone: true })).status).toBe(403);
    expect(JSON.stringify((await call('get', `/jobs/${job}`, customer)).body)).not.toMatch(/checklist|step/i);
  });

  it('never reach another company', async () => {
    const job = await makeJob({ checklistId: await makeList() });
    const [step] = await steps(job);
    const theirs = `/jobs/${foreignJob}/checklist`;
    expect((await call('get', theirs, owner)).status).toBe(404);
    expect((await call('post', theirs, owner, { text: 'x' })).status).toBe(404);
    const [theirStep] = await steps(foreignJob, other);
    for (const path of [`${theirs}/${theirStep!.id}`, `/jobs/${job}/checklist/${theirStep!.id}`, `${theirs}/${step!.id}`]) {
      expect((await call('patch', path, owner, { isDone: true })).status).toBe(404);
      expect((await call('delete', path, owner)).status).toBe(404);
    }
    for (const id of [foreignList, '00000000-0000-4000-8000-000000000000']) {
      for (const res of [
        await call('post', `/jobs/${job}/checklist`, owner, { checklistId: id }),
        await call('post', '/jobs', owner, { customerId: customer.profileId, title: 'x', checklistId: id }),
      ]) expect([res.status, res.body.error.details]).toEqual([422, { field: 'checklistId' }]);
    }
  });

  it('go on to the next visit unticked, and do not stop a job from being completed', async () => {
    const job = await makeJob({
      checklistId: await makeList(), scheduledStart: '2040-01-10T15:00:00Z', status: 'scheduled',
      repeat: { every: 1, unit: 'month', timeZone: 'America/Chicago' },
    });
    const [step] = await steps(job);
    await call('patch', `/jobs/${job}/checklist/${step!.id}`, owner, { isDone: true });
    const done = await call('patch', `/jobs/${job}`, contractor, { status: 'completed' });
    expect(done.status).toBe(200);
    const { nextJobId } = (await call('get', `/jobs/${job}`, owner)).body.data;
    expect((await steps(nextJobId)).map(({ text, doneAt }) => [text, doneAt])).toEqual([['One', null], ['Two', null]]);
  });
});
