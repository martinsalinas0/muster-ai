import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let employee: Member;
let contractor: Member;
let customer: Member;

const ZONE = 'America/Chicago';
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  owner = await registerCompany('repeat');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
});

const create = (body: Record<string, unknown>, s: Session = owner) =>
  request(app).post('/jobs').set(bearer(s)).send({ customerId: customer.profileId, title: 'Tune-up', ...body });
const patch = (id: string, body: Record<string, unknown>, s: Session = owner) =>
  request(app).patch(`/jobs/${id}`).set(bearer(s)).send(body);
const read = async (id: string, s: Session = owner) => (await request(app).get(`/jobs/${id}`).set(bearer(s))).body.data;
const jobCount = async () => (await pool.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n;
const every = (n: number, unit: string) => ({ every: n, unit, timeZone: ZONE });

/** Creates a repeating job, ends it, and returns both visits. */
async function nextOf(start: string, repeat: object, more: Record<string, unknown> = {}, status = 'completed') {
  const made = await create({ scheduledStart: start, status: 'scheduled', repeat, ...more });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const ended = await patch(made.body.data.id, { status });
  expect(ended.status).toBe(200);
  return { job: ended.body.data, next: await read(ended.body.data.nextJobId) };
}

describe('a job that repeats', () => {
  it('creates the next one, with the same details, when it is completed', async () => {
    const details = {
      description: 'Change the filter',
      contractorId: contractor.profileId,
      assignedEmployeeId: employee.profileId,
      serviceAddress: '1 Oak St',
      amountCents: 9900,
    };
    const { job, next } = await nextOf('2040-01-10T15:00:00Z', every(3, 'month'), {
      ...details,
      scheduledEnd: '2040-01-10T16:30:00Z',
    });
    expect(job).toMatchObject({ status: 'completed', nextJobId: next.id });
    expect(next).toMatchObject({
      ...details,
      title: 'Tune-up',
      customerId: customer.profileId,
      status: 'scheduled',
      completedAt: null,
      nextJobId: null,
      repeat: every(3, 'month'),
      // 9:00 in Chicago in winter and in summer.
      scheduledStart: '2040-04-10T14:00:00.000Z',
      scheduledEnd: '2040-04-10T15:30:00.000Z',
    });
  });

  it('follows the calendar', async () => {
    const start = async (from: string, repeat: object) => (await nextOf(from, repeat)).next.scheduledStart;
    expect(await start('2040-01-10T15:00:00Z', every(2, 'week'))).toBe('2040-01-24T15:00:00.000Z');
    expect(await start('2041-01-31T15:00:00Z', every(1, 'month'))).toBe('2041-02-28T15:00:00.000Z');
    expect(await start('2040-01-10T15:00:00Z', every(1, 'year'))).toBe('2041-01-10T15:00:00.000Z');
  });

  it('skips the dates that have passed when it is completed late', async () => {
    const started = new Date(Date.now() - 24 * DAY);
    const { next } = await nextOf(started.toISOString(), { every: 1, unit: 'week', timeZone: 'UTC' });
    expect(next.scheduledStart).toBe(new Date(started.getTime() + 28 * DAY).toISOString());
  });

  it('goes on after a cancelled visit, and only once for each visit', async () => {
    const { job, next } = await nextOf('2040-01-10T15:00:00Z', every(1, 'week'), {}, 'cancelled');
    const before = await jobCount();
    await patch(job.id, { status: 'scheduled' });
    expect((await patch(job.id, { status: 'completed' })).body.data.nextJobId).toBe(next.id);
    expect(await jobCount()).toBe(before);
  });

  it('stops when told to, or when the coming visit is deleted', async () => {
    const { next } = await nextOf('2040-01-10T15:00:00Z', every(1, 'week'));
    expect((await patch(next.id, { repeat: null })).body.data.repeat).toBeNull();
    expect((await patch(next.id, { status: 'completed' })).body.data.nextJobId).toBeNull();

    const second = await nextOf('2040-01-10T15:00:00Z', every(1, 'week'));
    await request(app).delete(`/jobs/${second.next.id}`).set(bearer(owner));
    const before = await jobCount();
    expect((await patch(second.job.id, { title: 'Renamed' })).body.data.nextJobId).toBeNull();
    expect(await jobCount()).toBe(before);
  });

  it('goes on when the contractor completes it, without telling them more', async () => {
    const made = await create({ scheduledStart: '2040-01-10T15:00:00Z', repeat: every(1, 'week'), contractorId: contractor.profileId });
    const id = made.body.data.id;
    const seen = (await patch(id, { status: 'completed' }, contractor)).body.data;
    for (const job of [seen, await read(id, contractor), await read(id, customer)]) {
      expect(job.id).toBe(id);
      expect(job).not.toHaveProperty('repeat');
      expect(job).not.toHaveProperty('nextJobId');
    }
    expect((await read(id)).nextJobId).toEqual(expect.any(String));
  });

  it('leaves out people who were deactivated, and keeps the attached photos', async () => {
    const gone = await createUserAndLogin(owner.companyId, 'contractor');
    const photo = await insertRow('photos', {
      company_id: owner.companyId,
      customer_id: customer.profileId,
      uploaded_by_name: 'Test',
    });
    const made = await create({
      scheduledStart: '2040-01-10T15:00:00Z',
      repeat: every(1, 'week'),
      contractorId: gone.profileId,
      profilePhotoIds: [photo],
    });
    await request(app).patch(`/contractors/${gone.profileId}`).set(bearer(owner)).send({ isActive: false });
    const { nextJobId } = (await patch(made.body.data.id, { status: 'completed' })).body.data;
    expect((await read(nextJobId)).contractorId).toBeNull();
    const photos = await request(app).get(`/jobs/${nextJobId}/photos`).set(bearer(owner));
    expect(photos.body.data.items.map((p: { id: string }) => p.id)).toEqual([photo]);
  });

  it('can be entered when it is already done', async () => {
    const made = await create({ scheduledStart: '2040-01-10T15:00:00Z', status: 'completed', repeat: every(1, 'year') });
    expect(made.body.data.nextJobId).toEqual(expect.any(String));
  });
});

describe('repeat input', () => {
  it('needs a start, also later', async () => {
    const res = await create({ repeat: every(1, 'week') });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('scheduledStart');
    const { id } = (await create({ scheduledStart: '2040-01-10T15:00:00Z', repeat: every(1, 'week') })).body.data;
    expect((await patch(id, { scheduledStart: null })).status).toBe(400);
    const plain = (await create({})).body.data;
    expect(plain).toMatchObject({ repeat: null, nextJobId: null });
    expect((await patch(plain.id, { repeat: every(1, 'week') })).status).toBe(400);
  });

  it('refuses what makes no sense', async () => {
    const bad = [every(0, 'week'), every(53, 'week'), every(1, 'day'), { ...every(1, 'week'), timeZone: 'Mars/Base' }, 'weekly'];
    for (const repeat of bad) {
      expect((await create({ scheduledStart: '2040-01-10T15:00:00Z', repeat })).status, JSON.stringify(repeat)).toBe(400);
    }
    expect((await create({ nextJobId: '00000000-0000-4000-8000-000000000000' })).status).toBe(400);
  });

  it('is refused on a visit that already has a next one', async () => {
    const { job } = await nextOf('2040-01-10T15:00:00Z', every(1, 'week'));
    expect((await patch(job.id, { repeat: null })).status).toBe(409);
  });

  it('is closed to contractors and to other companies', async () => {
    const { id } = (
      await create({ scheduledStart: '2040-01-10T15:00:00Z', repeat: every(1, 'week'), contractorId: contractor.profileId })
    ).body.data;
    expect((await patch(id, { repeat: null }, contractor)).status).toBe(400);
    const other = await registerCompany('repeat-b');
    const before = await jobCount();
    expect((await patch(id, { status: 'completed' }, other)).status).toBe(404);
    expect(await jobCount()).toBe(before);
    expect((await read(id)).status).toBe('new');
  });
});
