import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { REFERENCE_CONSTRAINTS } from '../src/modules/jobs/jobs.repo.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';

type Member = Session & { profileId: string | null };
interface Tenant {
  owner: Session;
  employee: Member;
  contractor: Member;
  customer: Member;
}

async function makeTenant(label: string): Promise<Tenant> {
  const owner = await registerCompany(label);
  return {
    owner,
    employee: await createUserAndLogin(owner.companyId, 'employee'),
    contractor: await createUserAndLogin(owner.companyId, 'contractor'),
    customer: await createUserAndLogin(owner.companyId, 'customer'),
  };
}

let a: Tenant;
let b: Tenant;

beforeAll(async () => {
  a = await makeTenant('job-a');
  b = await makeTenant('job-b');
});

const post = (s: Session, body: Record<string, unknown>) => request(app).post('/jobs').set(bearer(s)).send(body);
const getJob = (s: Session, id: string) => request(app).get(`/jobs/${id}`).set(bearer(s));
const patchJob = (s: Session, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/jobs/${id}`).set(bearer(s)).send(body);
const deleteJob = (s: Session, id: string) => request(app).delete(`/jobs/${id}`).set(bearer(s));

const createJob = async (t: Tenant, body: Record<string, unknown> = {}) => {
  const res = await post(t.owner, { customerId: t.customer.profileId, title: 'Leaky faucet', ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const nameOf = async (table: 'customers' | 'contractors' | 'employees', id: string | null) =>
  (await pool.query<{ name: string }>(`SELECT name FROM ${table} WHERE id = $1`, [id])).rows[0]!.name;

describe('people on jobs', () => {
  const PRIVATE = ['customerName', 'customerPhone', 'contractorName', 'assignedEmployeeName', 'amountCents'];

  it('shows each role exactly what it may know', async () => {
    const t = await makeTenant('job-names');
    const secret = { phone: '555-0199', notes: 'SECRET-NOTE' };
    await pool.query('UPDATE contractors SET phone = $2, notes = $3 WHERE id = $1', [
      t.contractor.profileId,
      secret.phone,
      secret.notes,
    ]);
    await pool.query('UPDATE employees SET phone = $2 WHERE id = $1', [t.employee.profileId, secret.phone]);
    await pool.query("UPDATE customers SET phone = '555-0100', notes = $2 WHERE id = $1", [
      t.customer.profileId,
      secret.notes,
    ]);
    const refs = { contractorId: t.contractor.profileId, assignedEmployeeId: t.employee.profileId };
    const job = await createJob(t, { ...refs, amountCents: 500 });

    const customerName = await nameOf('customers', t.customer.profileId);
    const workers = {
      contractorName: await nameOf('contractors', t.contractor.profileId),
      assignedEmployeeName: await nameOf('employees', t.employee.profileId),
    };
    const staff = { customerName, ...workers, amountCents: 500 };
    const expected: [Session, Record<string, unknown>][] = [
      [t.owner, staff],
      [t.employee, staff],
      [t.contractor, { customerName, customerPhone: '555-0100' }],
      [t.customer, { ...workers, amountCents: 500 }],
    ];
    const check = (seen: Record<string, unknown>, want: Record<string, unknown>) => {
      expect(Object.fromEntries(Object.entries(seen).filter(([key]) => PRIVATE.includes(key)))).toEqual(want);
      const text = JSON.stringify(seen);
      for (const hidden of [...Object.values(secret), t.employee.email, t.contractor.email, t.customer.email]) {
        expect(text).not.toContain(hidden);
      }
    };

    check(job, staff);
    for (const [session, want] of expected) {
      check((await getJob(session, job.id)).body.data, want);
      const listed = (await request(app).get('/jobs').set(bearer(session))).body.data.items;
      expect(listed).toHaveLength(1);
      check(listed[0], want);
    }
    const status = await patchJob(t.contractor, job.id, { status: 'in_progress' });
    expect(status.status).toBe(200);
    check(status.body.data, { customerName, customerPhone: '555-0100' });
  });

  it('gives null for no one, and follows a change of people', async () => {
    const t = await makeTenant('job-people');
    const job = await createJob(t, { contractorId: t.contractor.profileId });
    expect(job).toMatchObject({ assignedEmployeeName: null, contractorName: expect.any(String) });
    expect((await getJob(t.contractor, job.id)).body.data.customerPhone).toBeNull();
    const updated = (await patchJob(t.employee, job.id, { contractorId: null })).body.data;
    expect(updated.contractorName).toBeNull();
    expect((await getJob(t.customer, job.id)).body.data).toMatchObject({
      contractorName: null,
      assignedEmployeeName: null,
    });
  });
});

describe('jobs CRUD (owner)', () => {
  it('creates a job with defaults', async () => {
    expect(await createJob(a)).toEqual({
      id: expect.any(String),
      customerId: a.customer.profileId,
      customerName: await nameOf('customers', a.customer.profileId),
      contractorId: null,
      contractorName: null,
      assignedEmployeeId: null,
      crew: [],
      placeId: null,
      place: null,
      assignedEmployeeName: null,
      title: 'Leaky faucet',
      description: null,
      status: 'new',
      scheduledStart: null,
      scheduledEnd: null,
      serviceAddress: null,
      amountCents: null,
      completedAt: null,
      repeat: null,
      nextJobId: null,
      callbackOfId: null,
      callbackOfTitle: null,
      visitEmailedAt: null,
      visitEmailedStart: null,
      visitEmailedEnd: null,
      onTheWayEmailedAt: null,
      reportEmailedAt: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it('creates, reads, updates, and deletes a full job', async () => {
    const job = await createJob(a, {
      contractorId: a.contractor.profileId,
      assignedEmployeeId: a.employee.profileId,
      description: 'Under the sink',
      status: 'scheduled',
      scheduledStart: '2027-01-05T09:00:00-06:00',
      scheduledEnd: '2027-01-05T17:00:00Z',
      serviceAddress: '1407 Barton Hills Dr',
      amountCents: 22500,
    });
    expect(job).toMatchObject({
      contractorId: a.contractor.profileId,
      assignedEmployeeId: a.employee.profileId,
      scheduledStart: '2027-01-05T15:00:00.000Z',
      amountCents: 22500,
    });
    expect((await getJob(a.owner, job.id)).body.data).toEqual(job);

    const patch = await patchJob(a.owner, job.id, { title: 'New title', contractorId: null, amountCents: 0 });
    expect(patch.status).toBe(200);
    expect(patch.body.data).toMatchObject({
      title: 'New title',
      contractorId: null,
      amountCents: 0,
      assignedEmployeeId: a.employee.profileId,
    });

    const del = await deleteJob(a.owner, job.id);
    expect(del.body).toEqual({ success: true, data: { id: job.id, deleted: true } });
    expect((await getJob(a.owner, job.id)).status).toBe(404);
  });

  it('returns 404 for an unknown id, 400 for a malformed id, and 401 without a token', async () => {
    expect((await getJob(a.owner, MISSING)).status).toBe(404);
    expect((await patchJob(a.owner, MISSING, { title: 'x' })).status).toBe(404);
    expect((await deleteJob(a.owner, MISSING)).status).toBe(404);
    expect((await getJob(a.owner, 'nope')).status).toBe(400);
    expect((await request(app).get('/jobs')).status).toBe(401);
  });
});

describe('job status and completedAt', () => {
  it('sets completedAt on completion, keeps it on other edits, and clears it on reopening', async () => {
    const job = await createJob(a);
    const done = (await patchJob(a.owner, job.id, { status: 'completed' })).body.data;
    expect(done.completedAt).toEqual(expect.any(String));
    const edited = (await patchJob(a.owner, job.id, { status: 'completed', title: 'Edited' })).body.data;
    expect(edited.completedAt).toBe(done.completedAt);
    const renamed = (await patchJob(a.owner, job.id, { title: 'Again' })).body.data;
    expect(renamed.completedAt).toBe(done.completedAt);
    const reopened = (await patchJob(a.owner, job.id, { status: 'in_progress' })).body.data;
    expect(reopened).toMatchObject({ status: 'in_progress', completedAt: null });
  });

  it('sets completedAt when created as completed', async () => {
    expect((await createJob(a, { status: 'completed' })).completedAt).toEqual(expect.any(String));
  });
});

describe('job validation', () => {
  it.each([
    ['missing customer', { customerId: undefined }],
    ['null customer', { customerId: null }],
    ['malformed customer id', { customerId: 'nope' }],
    ['blank title', { title: ' ' }],
    ['unknown status', { status: 'done' }],
    ['date without a timezone', { scheduledStart: '2027-01-05T09:00:00' }],
    ['date that does not exist', { scheduledStart: '2027-02-30T09:00:00Z' }],
    ['end before start', { scheduledStart: '2027-01-05T09:00:00Z', scheduledEnd: '2027-01-05T08:00:00Z' }],
    ['negative amount', { amountCents: -1 }],
    ['fractional amount', { amountCents: 10.5 }],
    ['amount too large for the column', { amountCents: 2_147_483_648 }],
    ['client-supplied companyId', { companyId: MISSING }],
    ['client-supplied company_id', { company_id: MISSING }],
    ['client-supplied completedAt', { completedAt: '2027-01-05T09:00:00Z' }],
  ])('rejects create with %s', async (_label, body) => {
    const res = await post(a.owner, { customerId: a.customer.profileId, title: 'Job', ...body });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('checks a single changed date against the stored one', async () => {
    const job = await createJob(a, { scheduledStart: '2027-01-05T09:00:00Z', scheduledEnd: '2027-01-05T10:00:00Z' });
    for (const body of [{ scheduledEnd: '2027-01-05T08:00:00Z' }, { scheduledStart: '2027-01-05T11:00:00Z' }]) {
      const res = await patchJob(a.owner, job.id, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const cleared = await patchJob(a.owner, job.id, { scheduledStart: '2027-01-05T11:00:00Z', scheduledEnd: null });
    expect(cleared.status).toBe(200);
  });

  it('rejects invalid updates', async () => {
    const job = await createJob(a);
    for (const body of [{}, { title: null }, { customerId: null }, { status: null }, { companyId: MISSING }]) {
      expect((await patchJob(a.owner, job.id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe('job listing', () => {
  it('paginates, searches, and filters', async () => {
    const t = await makeTenant('job-list');
    await createJob(t, { title: 'Alpha', serviceAddress: '12 Oak St' });
    await createJob(t, { title: 'Bravo', status: 'scheduled', contractorId: t.contractor.profileId });
    await createJob(t, { title: 'Charlie', status: 'scheduled', assignedEmployeeId: t.employee.profileId });

    const list = async (qs: string) => {
      const res = await request(app).get(`/jobs${qs}`).set(bearer(t.owner));
      expect(res.status).toBe(200);
      return { titles: res.body.data.items.map((j: { title: string }) => j.title), pagination: res.body.data.pagination };
    };
    expect(await list('?page=2&pageSize=2')).toEqual({
      titles: ['Alpha'],
      pagination: { page: 2, pageSize: 2, total: 3, totalPages: 2 },
    });
    expect((await list('?status=scheduled')).titles).toEqual(['Charlie', 'Bravo']);
    expect((await list(`?contractorId=${t.contractor.profileId}`)).titles).toEqual(['Bravo']);
    expect((await list(`?assignedEmployeeId=${t.employee.profileId}`)).titles).toEqual(['Charlie']);
    expect((await list(`?customerId=${t.customer.profileId}`)).titles).toHaveLength(3);
    expect((await list(`?customerId=${MISSING}`)).titles).toEqual([]);
    expect((await list('?search=oak')).titles).toEqual(['Alpha']);
    expect((await list('?search=bravo&status=new')).titles).toEqual([]);
    for (const qs of ['?status=done', '?customerId=nope', '?companyId=x', '?pageSize=101']) {
      expect((await request(app).get(`/jobs${qs}`).set(bearer(t.owner))).status, qs).toBe(400);
    }
  });
});

describe('jobs in a range of dates', () => {
  const at = (day: number, hour = 9) => new Date(Date.UTC(2027, 2, day, hour)).toISOString();
  const range = `scheduledFrom=${at(10, 0)}&scheduledTo=${at(12, 0)}`;
  const titles = async (s: Session, qs: string) => {
    const res = await request(app).get(`/jobs?${qs}`).set(bearer(s));
    expect(res.status).toBe(200);
    return res.body.data.items.map((j: { title: string }) => j.title);
  };

  it('finds jobs that touch the range, earliest first', async () => {
    const t = await makeTenant('job-range');
    await createJob(t, { title: 'Second day', scheduledStart: at(11), scheduledEnd: at(11, 10) });
    await createJob(t, { title: 'Only an end', scheduledEnd: at(10, 12) });
    await createJob(t, { title: 'Only a start', scheduledStart: at(10) });
    await createJob(t, { title: 'All week', scheduledStart: at(8), scheduledEnd: at(14) });
    await createJob(t, { title: 'Day before', scheduledStart: at(9), scheduledEnd: at(9, 23) });
    await createJob(t, { title: 'Starts as it closes', scheduledStart: at(12, 0) });
    await createJob(t, { title: 'Not scheduled' });

    expect(await titles(t.owner, range)).toEqual(['All week', 'Only a start', 'Only an end', 'Second day']);
    expect(await titles(t.owner, `scheduledFrom=${at(12, 0)}`)).toEqual(['All week', 'Starts as it closes']);
    expect(await titles(t.owner, `${range}&pageSize=2&page=2`)).toEqual(['Only an end', 'Second day']);
  });

  it('does not widen what a role or another company may see', async () => {
    const t = await makeTenant('job-range-own');
    await createJob(t, { title: 'Theirs', scheduledStart: at(10), contractorId: t.contractor.profileId });
    const someoneElse = await insertRow('customers', { company_id: t.owner.companyId, business_name: 'Someone else' });
    await createJob(t, { title: 'Not theirs', scheduledStart: at(10), customerId: someoneElse });

    expect(await titles(t.employee, range)).toHaveLength(2);
    expect(await titles(t.contractor, range)).toEqual(['Theirs']);
    expect(await titles(t.customer, range)).toEqual(['Theirs']);
    expect(await titles(b.owner, range)).toEqual([]);
  });

  it('refuses a date without a time zone', async () => {
    for (const qs of ['scheduledFrom=2027-03-10', 'scheduledTo=2027-03-10T00:00:00', 'scheduledFrom=soon']) {
      expect((await request(app).get(`/jobs?${qs}`).set(bearer(a.owner))).status, qs).toBe(400);
    }
  });
});

describe('job permissions', () => {
  it('employees can do everything except delete', async () => {
    const job = await createJob(a, { amountCents: 500 });
    expect((await getJob(a.employee, job.id)).body.data.amountCents).toBe(500);
    expect((await post(a.employee, { customerId: a.customer.profileId, title: 'By employee' })).status).toBe(201);
    expect((await patchJob(a.employee, job.id, { title: 'Edited' })).status).toBe(200);
    expect((await deleteJob(a.employee, job.id)).status).toBe(403);
  });

  it('contractors see only assigned jobs, without the amount, and change only the status', async () => {
    const t = await makeTenant('job-con');
    const mine = await createJob(t, { contractorId: t.contractor.profileId, amountCents: 64000 });
    const other = await createJob(t, { title: 'Not theirs' });

    const list = await request(app).get('/jobs').set(bearer(t.contractor));
    expect(list.body.data.items.map((j: { id: string }) => j.id)).toEqual([mine.id]);
    expect(list.body.data.pagination.total).toBe(1);
    expect(list.body.data.items[0]).not.toHaveProperty('amountCents');
    expect((await getJob(t.contractor, mine.id)).body.data).not.toHaveProperty('amountCents');

    const patch = await patchJob(t.contractor, mine.id, { status: 'completed' });
    expect(patch.status).toBe(200);
    expect(patch.body.data).toMatchObject({ status: 'completed', completedAt: expect.any(String) });
    expect(patch.body.data).not.toHaveProperty('amountCents');
    for (const body of [{ title: 'x' }, { status: 'new', amountCents: 1 }, { contractorId: null }]) {
      expect((await patchJob(t.contractor, mine.id, body)).status, JSON.stringify(body)).toBe(400);
    }

    expect((await getJob(t.contractor, other.id)).status).toBe(404);
    expect((await patchJob(t.contractor, other.id, { status: 'cancelled' })).status).toBe(404);
    expect((await getJob(t.owner, other.id)).body.data.status).toBe('new');
    expect((await post(t.contractor, { customerId: t.customer.profileId, title: 'x' })).status).toBe(403);
    expect((await deleteJob(t.contractor, mine.id)).status).toBe(403);

    // Access ends when the job is reassigned.
    await patchJob(t.owner, mine.id, { contractorId: null });
    expect((await getJob(t.contractor, mine.id)).status).toBe(404);
  });

  it('customers see only their own jobs and cannot write', async () => {
    const t = await makeTenant('job-cust');
    const mine = await createJob(t, { amountCents: 100 });
    const someoneElse = await insertRow('customers', { company_id: t.owner.companyId, business_name: 'Someone else' });
    const other = await createJob(t, { customerId: someoneElse });

    const list = await request(app).get('/jobs').set(bearer(t.customer));
    expect(list.body.data.items.map((j: { id: string }) => j.id)).toEqual([mine.id]);
    expect((await getJob(t.customer, mine.id)).body.data.amountCents).toBe(100);
    expect((await getJob(t.customer, other.id)).status).toBe(404);
    // A filter cannot widen the scope.
    const probe = await request(app).get(`/jobs?customerId=${someoneElse}`).set(bearer(t.customer));
    expect(probe.body.data.pagination.total).toBe(0);
    expect((await patchJob(t.customer, mine.id, { status: 'cancelled' })).status).toBe(403);
    expect((await post(t.customer, { customerId: t.customer.profileId, title: 'x' })).status).toBe(403);
    expect((await deleteJob(t.customer, mine.id)).status).toBe(403);
  });
});

describe('job tenant isolation', () => {
  it("company B cannot read, list, update, or delete company A's job", async () => {
    const job = await createJob(a, { title: 'Belongs To A', contractorId: a.contractor.profileId });
    for (const s of [b.owner, b.employee, b.contractor, b.customer]) {
      const res = await getJob(s, job.id);
      expect(res.status).toBe(404);
      expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Job not found' });
    }
    const list = await request(app).get('/jobs?search=Belongs').set(bearer(b.owner));
    expect(list.body.data.pagination.total).toBe(0);
    const byCustomer = await request(app).get(`/jobs?customerId=${a.customer.profileId}`).set(bearer(b.owner));
    expect(byCustomer.body.data.pagination.total).toBe(0);
    expect((await patchJob(b.owner, job.id, { title: 'Hijacked' })).status).toBe(404);
    expect((await patchJob(b.contractor, job.id, { status: 'cancelled' })).status).toBe(404);
    expect((await deleteJob(b.owner, job.id)).status).toBe(404);
    expect((await getJob(a.owner, job.id)).body.data).toEqual(job);
  });

  it.each([
    ['customerId', () => b.customer.profileId],
    ['contractorId', () => b.contractor.profileId],
    ['assignedEmployeeId', () => b.employee.profileId],
  ])("refuses another company's %s exactly like a missing one", async (field, foreignId) => {
    const job = await createJob(a);
    const expected = {
      success: false,
      error: {
        code: 'INVALID_REFERENCE',
        message: `${field} does not reference an existing record`,
        details: { field },
      },
    };
    for (const id of [foreignId(), MISSING]) {
      const create = await post(a.owner, { customerId: a.customer.profileId, title: 'Bad reference', [field]: id });
      expect(create.status).toBe(422);
      expect(create.body).toEqual(expected);
      const update = await patchJob(a.owner, job.id, { [field]: id });
      expect(update.status).toBe(422);
      expect(update.body).toEqual(expected);
    }
    expect((await getJob(a.owner, job.id)).body.data).toEqual(job);
    expect((await pool.query("SELECT 1 FROM jobs WHERE title = 'Bad reference'")).rowCount).toBe(0);
  });

  it('knows the real names of the foreign keys it maps to 422', async () => {
    const { rows } = await pool.query("SELECT conname FROM pg_constraint WHERE conrelid IN ('jobs'::regclass, 'job_crew'::regclass) AND contype = 'f'");
    expect(rows.map((r) => r.conname)).toEqual(expect.arrayContaining(Object.keys(REFERENCE_CONSTRAINTS)));
  });
});
