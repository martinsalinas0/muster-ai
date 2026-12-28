import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { settleBackground } from '../src/lib/background.ts';
import { sentEmails } from '../src/lib/email.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';
type Person = Session & { profileId: string | null };

let owner: Session;
let admin: Person;
let employee: Person;
let contractor: Person;
let helper: Person;
let customer: Person;
let ownerB: Session;

beforeAll(async () => {
  owner = await registerCompany('problem-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  helper = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('problem-b');
});

beforeEach(async () => {
  await settleBackground();
  sentEmails.length = 0;
});

const makeJob = async () => {
  const jobId = await insertRow('jobs', {
    company_id: owner.companyId,
    customer_id: customer.profileId,
    contractor_id: contractor.profileId,
    title: 'Secret title',
  });
  await pool.query('INSERT INTO job_crew (company_id, job_id, contractor_id, position) VALUES ($1, $2, $3, 0)', [
    owner.companyId,
    jobId,
    helper.profileId,
  ]);
  return jobId;
};

const report = (s: Session, jobId: string, body: object = { body: 'Pump leaks' }) =>
  request(app).post(`/jobs/${jobId}/problems`).set(bearer(s)).send(body);
const list = (s: Session, jobId: string, qs = '') => request(app).get(`/jobs/${jobId}/problems${qs}`).set(bearer(s));
const resolve = (s: Session, jobId: string, id: string, body: object = { resolved: true }) =>
  request(app).patch(`/jobs/${jobId}/problems/${id}`).set(bearer(s)).send(body);
const bodies = async (s: Session, jobId: string) => {
  const { data } = (await list(s, jobId)).body;
  // The total must match what is visible, or it would reveal the others.
  expect(data.pagination.total).toBe(data.items.length);
  return data.items.map((p: { body: string }) => p.body);
};
const dashboardCount = async () => (await request(app).get('/dashboard').set(bearer(owner))).body.data.counts.problems;
const listed = async () =>
  (await request(app).get('/jobs?view=problems').set(bearer(owner))).body.data.items.map((j: { id: string }) => j.id);

describe('problems on a job', () => {
  it('are reported by anyone working on it, and each contractor sees only their own', async () => {
    const jobId = await makeJob();
    const res = await report(contractor, jobId, { body: ' Pump leaks ' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      id: expect.any(String),
      jobId,
      body: 'Pump leaks',
      reportedByName: 'Test contractor',
      createdAt: expect.any(String),
      resolvedAt: null,
      resolvedByName: null,
    });
    expect((await report(helper, jobId, { body: 'Gate stuck' })).status).toBe(201);
    expect((await report(employee, jobId, { body: 'No power' })).status).toBe(201);
    for (const s of [owner, admin, employee]) {
      expect(await bodies(s, jobId)).toEqual(['No power', 'Gate stuck', 'Pump leaks']);
    }
    expect(await bodies(contractor, jobId)).toEqual(['Pump leaks']);
    expect(await bodies(helper, jobId)).toEqual(['Gate stuck']);
  });

  it('stay on the dashboard until sorted, with a list of the same jobs', async () => {
    const before = await dashboardCount();
    const jobId = await makeJob();
    const { id } = (await report(contractor, jobId)).body.data;
    const second = (await report(contractor, jobId, { body: 'Another' })).body.data;
    expect(await dashboardCount()).toBe(before + 1);
    expect(await listed()).toContain(jobId);

    const sorted = await resolve(employee, jobId, id);
    expect(sorted.body.data).toMatchObject({ resolvedAt: expect.any(String), resolvedByName: 'Test employee' });
    // Marking it again keeps who did it first.
    expect((await resolve(owner, jobId, id)).body.data).toEqual(sorted.body.data);
    expect(await dashboardCount()).toBe(before + 1);
    expect(await bodies(owner, jobId)).toEqual(['Another', 'Pump leaks']);
    await resolve(owner, jobId, second.id);
    expect(await dashboardCount()).toBe(before);
    expect(await listed()).not.toContain(jobId);

    expect((await resolve(owner, jobId, id, { resolved: false })).body.data).toMatchObject({ resolvedAt: null, resolvedByName: null });
    expect(await dashboardCount()).toBe(before + 1);
  });

  it('are never shown to customers, and only staff mark them as sorted', async () => {
    const jobId = await makeJob();
    const { id } = (await report(contractor, jobId)).body.data;
    expect((await list(customer, jobId)).status).toBe(403);
    expect((await report(customer, jobId)).status).toBe(403);
    for (const s of [customer, contractor]) {
      expect((await resolve(s, jobId, id)).status).toBe(403);
      expect((await request(app).get('/jobs?view=problems').set(bearer(s))).status).toBe(403);
      expect(JSON.stringify((await request(app).get(`/jobs/${jobId}`).set(bearer(s))).body)).not.toMatch(/problem|leaks/i);
    }
    expect((await request(app).get(`/jobs/${jobId}/problems`)).status).toBe(401);
  });

  it('cannot be reported or read on a job the contractor is not on', async () => {
    const jobId = await insertRow('jobs', { company_id: owner.companyId, customer_id: customer.profileId, title: 'Other' });
    expect((await report(contractor, jobId)).status).toBe(404);
    expect((await list(contractor, jobId)).status).toBe(404);
  });

  it('validates input and limits open ones', async () => {
    const jobId = await makeJob();
    for (const body of [{}, { body: ' ' }, { body: 'x'.repeat(2001) }, { body: 'x', companyId: MISSING }, { body: 'x', reportedByName: 'Fake' }]) {
      expect((await report(owner, jobId, body)).status).toBe(400);
    }
    expect((await report(owner, MISSING)).status).toBe(404);
    const { id } = (await report(owner, jobId)).body.data;
    for (const body of [{}, { resolved: 'yes' }, { resolved: true, body: 'x' }]) {
      expect((await resolve(owner, jobId, id, body)).status).toBe(400);
    }
    expect((await resolve(owner, jobId, MISSING)).status).toBe(404);
    expect((await resolve(owner, await makeJob(), id)).status).toBe(404);
    for (let i = 0; i < 19; i++) expect((await report(owner, jobId)).status).toBe(201);
    expect((await report(owner, jobId)).status).toBe(409);
    const page = (await list(owner, jobId, '?page=2&pageSize=15')).body.data;
    expect(page.items).toHaveLength(5);
    expect(page.pagination).toEqual({ page: 2, pageSize: 15, total: 20, totalPages: 2 });
  });

  it('email the owner, and admins if turned on, without anything typed, up to a daily limit', async () => {
    await pool.query('UPDATE job_problems SET notified_at = NULL WHERE company_id = $1', [owner.companyId]);
    const jobId = await makeJob();
    await report(contractor, jobId);
    await settleBackground();
    expect(sentEmails.map((e) => e.to)).toEqual([owner.email]);
    expect(sentEmails[0]!.text).toContain(`/jobs/${jobId}`);
    expect(JSON.stringify(sentEmails[0])).not.toMatch(/leaks|Secret|contractor|problem-a Services/i);

    await pool.query('UPDATE companies SET email_admins_on_quote_answer = true WHERE id = $1', [owner.companyId]);
    sentEmails.length = 0;
    await report(contractor, jobId);
    await settleBackground();
    expect(sentEmails.map((e) => e.to).sort()).toEqual([admin.email, owner.email].sort());

    await pool.query('UPDATE job_problems SET notified_at = now() WHERE company_id = $1', [owner.companyId]);
    sentEmails.length = 0;
    expect((await report(contractor, jobId)).status).toBe(201);
    await settleBackground();
    expect(sentEmails).toEqual([]);
  });

  it('keep the name when the login is deleted, and go with the job', async () => {
    const leaver = await createUserAndLogin(owner.companyId, 'employee');
    const jobId = await makeJob();
    await report(leaver, jobId);
    expect((await request(app).delete(`/employees/${leaver.profileId}`).set(bearer(owner))).status).toBe(200);
    expect((await list(owner, jobId)).body.data.items[0].reportedByName).toBe('Test employee');
    expect((await request(app).delete(`/jobs/${jobId}`).set(bearer(owner))).status).toBe(200);
    expect((await pool.query('SELECT 1 FROM job_problems WHERE job_id = $1', [jobId])).rowCount).toBe(0);
  });

  it("are out of another company's reach", async () => {
    const jobId = await makeJob();
    const problem = (await report(owner, jobId)).body.data;
    const contractorB = await createUserAndLogin(ownerB.companyId, 'contractor');
    for (const s of [ownerB, contractorB]) {
      expect((await list(s, jobId)).status).toBe(404);
      expect((await report(s, jobId)).status).toBe(404);
    }
    expect((await resolve(ownerB, jobId, problem.id)).status).toBe(404);
    expect((await request(app).get('/jobs?view=problems').set(bearer(ownerB))).body.data.items).toEqual([]);
    expect((await request(app).get('/dashboard').set(bearer(ownerB))).body.data.counts.problems).toBe(0);
    expect((await list(owner, jobId)).body.data.items).toEqual([problem]);
  });
});
