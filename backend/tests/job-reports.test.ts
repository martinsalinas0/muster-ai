import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { MAX_PER_DOCUMENT_PER_DAY } from '../src/lib/customer-emails.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Person = Session & { profileId: string | null };
const MISSING = '00000000-0000-4000-8000-000000000000';
const TO = 'pat@example.test';
/** Pictures that differ in their last byte. */
const picture = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, n]);

let owner: Session;
let employee: Person;
let contractor: Person;
let customer: Person;
let ownerB: Session;
let customerId: string;

beforeAll(async () => {
  owner = await registerCompany('report-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('report-b');
  customerId = await insertRow('customers', { company_id: owner.companyId, first_name: 'SECRETNAME', email: TO });
});
afterEach(() => vi.restoreAllMocks());

const makeJob = (extra: Record<string, unknown> = {}) =>
  insertRow('jobs', {
    company_id: owner.companyId,
    customer_id: customerId,
    contractor_id: contractor.profileId,
    title: 'New water heater',
    description: 'SECRETDESCRIPTION',
    status: 'completed',
    completed_at: '2026-12-01T18:00:00Z',
    service_address: '1 Main St',
    amount_cents: 98765,
    ...extra,
  });
const post = (s: Session, path: string, body?: object) => request(app).post(path).set(bearer(s)).send(body);
const get = (s: Session, path: string) => request(app).get(path).set(bearer(s));
const patch = (id: string, body: object) => request(app).patch(`/jobs/${id}`).set(bearer(owner)).send(body);
const send = (id: string, s: Session = owner) => post(s, `/jobs/${id}/report/email`);
const open = (token: string) => request(app).post('/public/job-report').send({ token });
const openPhoto = (token: string, index: unknown) => request(app).post('/public/job-report/photo').send({ token, index });
const lastToken = () => /#token=(\S+)/.exec(sentEmails.at(-1)!.text)![1]!;
const addPhoto = async (jobId: string, n: number, visible: boolean) => {
  const res = await request(app)
    .post(`/jobs/${jobId}/photos?visibleToCustomer=${visible}`)
    .set(bearer(employee))
    .set('Content-Type', 'image/jpeg')
    .send(picture(n));
  expect(res.status).toBe(201);
  return res.body.data.id as string;
};
async function emailed(jobId: string): Promise<string> {
  const res = await send(jobId);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return lastToken();
}

describe('a job report', () => {
  it('shows only what was shared, without ids, prices, or names', async () => {
    const jobId = await makeJob();
    await post(owner, `/jobs/${jobId}/notes`, { body: 'Old one was rusted', visibleToCustomer: true });
    await post(owner, `/jobs/${jobId}/notes`, { body: 'SECRETNOTE' });
    await post(owner, `/jobs/${jobId}/notes`, { body: 'SECRETNOTE', visibleToContractor: true });
    await post(owner, `/jobs/${jobId}/problems`, { body: 'SECRETPROBLEM' });
    await post(owner, `/jobs/${jobId}/checklist`, { text: 'SECRETSTEP' });
    const first = await addPhoto(jobId, 1, true);
    await addPhoto(jobId, 2, false);
    await addPhoto(jobId, 3, true);
    await request(app).patch(`/jobs/${jobId}/photos/${first}`).set(bearer(owner)).send({ caption: 'Before' });
    const profilePhoto = await insertRow('photos', { company_id: owner.companyId, customer_id: customerId, uploaded_by_name: 'X' });
    expect((await request(app).put(`/jobs/${jobId}/profile-photos`).set(bearer(owner)).send({ photoIds: [profilePhoto] })).status).toBe(200);

    const token = await emailed(jobId);
    const res = await open(token);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      company: expect.objectContaining({ name: 'report-a Services' }),
      title: 'New water heater',
      completedAt: '2026-12-01T18:00:00.000Z',
      placeLabel: null,
      serviceAddress: '1 Main St',
      photos: [{ caption: 'Before' }, { caption: null }],
      notes: [{ body: 'Old one was rusted', createdAt: expect.any(String) }],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/SECRET|98765|contractor|[0-9a-f]{8}-[0-9a-f]{4}-/i);

    expect((await openPhoto(token, 0)).body).toEqual(picture(1));
    const second = await openPhoto(token, 1);
    expect(second.body).toEqual(picture(3));
    expect(second.headers['content-type']).toBe('image/jpeg');
    expect((await openPhoto(token, 2)).status).toBe(404);

    // Staff see the same before sending.
    expect((await get(employee, `/jobs/${jobId}/report`)).body.data).toEqual(res.body.data);
    expect((await get(employee, `/jobs/${jobId}/report/photos/1`)).body).toEqual(picture(3));
    expect((await get(employee, `/jobs/${jobId}/report/photos/2`)).status).toBe(404);
  });

  it('follows what is shared later', async () => {
    const jobId = await makeJob();
    const id = await addPhoto(jobId, 1, true);
    const token = await emailed(jobId);
    await request(app).patch(`/jobs/${jobId}/photos/${id}`).set(bearer(owner)).send({ visibleToCustomer: false });
    expect((await open(token)).body.data.photos).toEqual([]);
    expect((await openPhoto(token, 0)).status).toBe(404);
  });
});

describe('sending it', () => {
  it('emails the address on file with nothing that was typed, and tells the sender only that it went', async () => {
    const jobId = await makeJob();
    const res = await send(jobId, employee);
    expect(res.body.data.reportEmailedAt).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toMatch(/pat@example|token/i);
    const email = sentEmails.at(-1)!;
    expect(email).toMatchObject({ to: TO, subject: 'Your job report from report-a Services' });
    expect(email.text).toMatch(/\/job-report#token=\S+/);
    expect(JSON.stringify(email)).not.toMatch(/SECRET|water heater|Main St/);
    const stored = (await pool.query('SELECT report_token_hash AS hash FROM jobs WHERE id = $1', [jobId])).rows[0].hash;
    expect(stored).not.toContain(lastToken());
    const [entry] = (await get(owner, `/jobs/${jobId}/history`)).body.data.items;
    expect(entry).toMatchObject({ byName: 'Test employee', action: 'emailed', changes: [{ field: 'email', from: null, to: 'report' }] });
  });

  it('replaces the link before it, unless the email fails', async () => {
    const jobId = await makeJob();
    const first = await emailed(jobId);
    const second = await emailed(jobId);
    expect((await open(first)).status).toBe(404);
    expect((await open(second)).status).toBe(200);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    expect((await send(jobId)).status).toBe(502);
    expect((await open(second)).status).toBe(200);
    const { rowCount } = await pool.query('SELECT 1 FROM customer_emails WHERE document_id = $1', [jobId]);
    expect(rowCount).toBe(2);
  });

  it('ends the link when the job is reopened or changes customer, for good', async () => {
    const reopened = await makeJob();
    const token = await emailed(reopened);
    const res = await patch(reopened, { status: 'in_progress' });
    expect(res.body.data.reportEmailedAt).toBeNull();
    for (const status of ['in_progress', 'completed']) {
      await patch(reopened, { status });
      expect((await open(token)).status).toBe(404);
      expect((await openPhoto(token, 0)).status).toBe(404);
    }
    const moved = await makeJob();
    const other = await emailed(moved);
    expect((await patch(moved, { customerId: customer.profileId })).body.data.reportEmailedAt).toBeNull();
    expect((await open(other)).status).toBe(404);
    const kept = await makeJob();
    const good = await emailed(kept);
    await patch(kept, { title: 'Renamed', status: 'completed' });
    expect((await open(good)).body.data.title).toBe('Renamed');
  });

  it('needs a completed job and an email address, and has a limit', async () => {
    const unfinished = await makeJob({ status: 'in_progress', completed_at: null });
    expect((await send(unfinished)).status).toBe(409);
    expect((await get(owner, `/jobs/${unfinished}/report`)).status).toBe(409);
    const nobody = await insertRow('customers', { company_id: owner.companyId, first_name: 'No', email: null });
    expect((await send(await makeJob({ customer_id: nobody }))).status).toBe(409);
    const jobId = await makeJob();
    for (let i = 0; i < MAX_PER_DOCUMENT_PER_DAY; i++) await emailed(jobId);
    const last = lastToken();
    expect((await send(jobId)).status).toBe(429);
    expect((await open(last)).status).toBe(200);
  });

  it('is not carried over to the next visit of a repeating job', async () => {
    const jobId = await makeJob({
      status: 'scheduled', completed_at: null, scheduled_start: '2026-12-01T15:00:00Z',
      repeat_every: 1, repeat_unit: 'month', repeat_time_zone: 'UTC',
    });
    const { nextJobId } = (await patch(jobId, { status: 'completed' })).body.data;
    const token = await emailed(jobId);
    expect((await get(owner, `/jobs/${nextJobId}`)).body.data.reportEmailedAt).toBeNull();
    expect((await open(token)).status).toBe(200);
  });

  it('is only for staff, and others are not told it was sent', async () => {
    const jobId = await makeJob({ customer_id: customer.profileId });
    await emailed(jobId);
    for (const s of [contractor, customer]) {
      expect((await send(jobId, s)).status).toBe(403);
      expect((await get(s, `/jobs/${jobId}/report`)).status).toBe(403);
      expect((await get(s, `/jobs/${jobId}/report/photos/0`)).status).toBe(403);
      expect((await get(s, `/jobs/${jobId}`)).body.data).not.toHaveProperty('reportEmailedAt');
    }
    expect((await request(app).post(`/jobs/${jobId}/report/email`)).status).toBe(401);
  });

  it('validates input', async () => {
    const jobId = await makeJob();
    const token = await emailed(jobId);
    expect((await post(owner, `/jobs/${jobId}/report/email`, { email: 'x@example.test' })).status).toBe(400);
    expect((await send('nope')).status).toBe(400);
    expect((await send(MISSING)).status).toBe(404);
    for (const index of [-1, 1.5, '0', undefined]) expect((await openPhoto(token, index)).status).toBe(400);
    expect((await open('')).status).toBe(400);
    expect((await open('unknown')).status).toBe(404);
    expect((await request(app).post('/public/job-report').send({ token, jobId })).status).toBe(400);
  });

  it("is out of another company's reach", async () => {
    const jobId = await makeJob();
    await addPhoto(jobId, 1, true);
    expect((await get(ownerB, `/jobs/${jobId}/report`)).status).toBe(404);
    expect((await get(ownerB, `/jobs/${jobId}/report/photos/0`)).status).toBe(404);
    const before = sentEmails.length;
    expect((await send(jobId, ownerB)).status).toBe(404);
    expect(sentEmails.length).toBe(before);
  });
});
