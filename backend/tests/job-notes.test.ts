import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';

let owner: Session;
let employee: Session;
let contractor: Session & { profileId: string | null };
let customer: Session & { profileId: string | null };
let ownerB: Session;

beforeAll(async () => {
  owner = await registerCompany('note-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('note-b');
});

const makeJob = (extra: Record<string, unknown> = {}) =>
  insertRow('jobs', {
    company_id: owner.companyId,
    customer_id: customer.profileId,
    contractor_id: contractor.profileId,
    title: 'Job',
    ...extra,
  });

const post = (s: Session, jobId: string, body: Record<string, unknown>) =>
  request(app).post(`/jobs/${jobId}/notes`).set(bearer(s)).send(body);
const patch = (s: Session, jobId: string, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/jobs/${jobId}/notes/${id}`).set(bearer(s)).send(body);
const del = (s: Session, jobId: string, id: string) =>
  request(app).delete(`/jobs/${jobId}/notes/${id}`).set(bearer(s));
const list = (s: Session, jobId: string, qs = '') => request(app).get(`/jobs/${jobId}/notes${qs}`).set(bearer(s));

const addNote = async (jobId: string, body: Record<string, unknown> = {}) => {
  const res = await post(owner, jobId, { body: 'Note', ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const seenBy = async (s: Session, jobId: string) => {
  const res = await list(s, jobId);
  expect(res.status).toBe(200);
  const bodies = res.body.data.items.map((n: { body: string }) => n.body);
  // The total must match what is visible, or it would reveal hidden notes.
  expect(res.body.data.pagination.total).toBe(bodies.length);
  return bodies;
};

describe('job note visibility', () => {
  it('is internal by default', async () => {
    const jobId = await makeJob();
    const note = await addNote(jobId, { body: ' Internal ' });
    expect(note).toEqual({
      id: expect.any(String),
      jobId,
      authorUserId: owner.userId,
      authorName: 'note-a Owner',
      body: 'Internal',
      visibleToCustomer: false,
      visibleToContractor: false,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(await seenBy(owner, jobId)).toEqual(['Internal']);
    expect(await seenBy(employee, jobId)).toEqual(['Internal']);
    expect(await seenBy(customer, jobId)).toEqual([]);
    expect(await seenBy(contractor, jobId)).toEqual([]);
  });

  it('shares each note only with the chosen audience', async () => {
    const jobId = await makeJob();
    await addNote(jobId, { body: 'internal' });
    await addNote(jobId, { body: 'customer', visibleToCustomer: true });
    await addNote(jobId, { body: 'contractor', visibleToContractor: true });
    await addNote(jobId, { body: 'both', visibleToCustomer: true, visibleToContractor: true });
    expect(await seenBy(owner, jobId)).toEqual(['both', 'contractor', 'customer', 'internal']);
    expect(await seenBy(customer, jobId)).toEqual(['both', 'customer']);
    expect(await seenBy(contractor, jobId)).toEqual(['both', 'contractor']);
  });

  it('can be shared and un-shared later', async () => {
    const jobId = await makeJob();
    const note = await addNote(jobId);
    expect((await patch(employee, jobId, note.id, { visibleToCustomer: true })).status).toBe(200);
    expect(await seenBy(customer, jobId)).toEqual(['Note']);
    expect(await seenBy(contractor, jobId)).toEqual([]);
    expect((await patch(employee, jobId, note.id, { visibleToCustomer: false })).status).toBe(200);
    expect(await seenBy(customer, jobId)).toEqual([]);
  });

  it('does not show customers or contractors the sharing settings', async () => {
    const jobId = await makeJob();
    await addNote(jobId, { visibleToCustomer: true, visibleToContractor: true });
    for (const s of [customer, contractor]) {
      const [note] = (await list(s, jobId)).body.data.items;
      expect(Object.keys(note).sort()).toEqual(['authorName', 'body', 'createdAt', 'id', 'jobId', 'updatedAt']);
    }
  });

  it("hides shared notes on jobs that are not the caller's", async () => {
    const otherCustomer = await insertRow('customers', { company_id: owner.companyId, business_name: 'Other' });
    const jobId = await makeJob({ customer_id: otherCustomer, contractor_id: null });
    await addNote(jobId, { visibleToCustomer: true, visibleToContractor: true });
    expect((await list(customer, jobId)).status).toBe(404);
    expect((await list(contractor, jobId)).status).toBe(404);
  });
});

describe('job note writes', () => {
  it('owners and employees write; only owners delete; others cannot write', async () => {
    const jobId = await makeJob();
    const created = await post(employee, jobId, { body: 'By employee' });
    expect(created.status).toBe(201);
    const { id } = created.body.data;
    expect((await patch(owner, jobId, id, { body: 'Edited' })).body.data.body).toBe('Edited');
    for (const s of [customer, contractor]) {
      expect((await post(s, jobId, { body: 'x' })).status).toBe(403);
      expect((await patch(s, jobId, id, { visibleToCustomer: true })).status).toBe(403);
      expect((await del(s, jobId, id)).status).toBe(403);
    }
    expect((await del(employee, jobId, id)).status).toBe(403);
    expect((await del(owner, jobId, id)).body).toEqual({ success: true, data: { id, deleted: true } });
    expect((await del(owner, jobId, id)).status).toBe(404);
    expect((await request(app).get(`/jobs/${jobId}/notes`)).status).toBe(401);
  });

  it('validates input', async () => {
    const jobId = await makeJob();
    const { id } = await addNote(jobId);
    for (const body of [{}, { body: ' ' }, { body: 'x'.repeat(5001) }, { body: 'x', companyId: MISSING }, { body: 'x', authorName: 'Fake' }, { body: 'x', visibleToCustomer: 'yes' }]) {
      expect((await post(owner, jobId, body)).status).toBe(400);
    }
    for (const body of [{}, { body: null }, { jobId: MISSING }]) {
      expect((await patch(owner, jobId, id, body)).status).toBe(400);
    }
    expect((await list(owner, 'nope')).status).toBe(400);
    expect((await patch(owner, jobId, 'nope', { body: 'x' })).status).toBe(400);
    expect((await list(owner, MISSING)).status).toBe(404);
    expect((await post(owner, MISSING, { body: 'x' })).status).toBe(404);
  });

  it('cannot be reached through a different job', async () => {
    const jobId = await makeJob();
    const otherJob = await makeJob();
    const { id } = await addNote(jobId);
    expect((await patch(owner, otherJob, id, { body: 'x' })).status).toBe(404);
    expect((await del(owner, otherJob, id)).status).toBe(404);
    expect(await seenBy(owner, jobId)).toEqual(['Note']);
  });

  it('paginates newest first', async () => {
    const jobId = await makeJob();
    for (const body of ['one', 'two', 'three']) await addNote(jobId, { body });
    const res = await list(owner, jobId, '?page=2&pageSize=2');
    expect(res.body.data.items.map((n: { body: string }) => n.body)).toEqual(['one']);
    expect(res.body.data.pagination).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
  });

  it("keeps the author's name after their login is deleted, and is deleted with the job", async () => {
    const author = await createUserAndLogin(owner.companyId, 'employee');
    const jobId = await makeJob();
    const { id } = (await post(author, jobId, { body: 'Kept' })).body.data;
    expect((await request(app).delete(`/employees/${author.profileId}`).set(bearer(owner))).status).toBe(200);
    const [note] = (await list(owner, jobId)).body.data.items;
    expect(note).toMatchObject({ body: 'Kept', authorUserId: null, authorName: 'Test employee' });

    expect((await request(app).delete(`/jobs/${jobId}`).set(bearer(owner))).status).toBe(200);
    expect((await pool.query('SELECT 1 FROM job_notes WHERE id = $1', [id])).rowCount).toBe(0);
  });
});

describe('job note tenant isolation', () => {
  it("company B cannot list, create, update, or delete notes on company A's job", async () => {
    const jobId = await makeJob();
    const note = await addNote(jobId, { visibleToCustomer: true, visibleToContractor: true });
    expect((await list(ownerB, jobId)).status).toBe(404);
    expect((await list(await createUserAndLogin(ownerB.companyId, 'customer'), jobId)).status).toBe(404);
    expect((await list(await createUserAndLogin(ownerB.companyId, 'contractor'), jobId)).status).toBe(404);
    expect((await post(ownerB, jobId, { body: 'x' })).status).toBe(404);
    expect((await patch(ownerB, jobId, note.id, { body: 'Hijacked' })).status).toBe(404);
    expect((await del(ownerB, jobId, note.id)).status).toBe(404);
    expect((await list(owner, jobId)).body.data.items).toEqual([note]);
  });
});
