import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { MAX_PER_DOCUMENT_PER_DAY, MAX_VISIT_EMAILS_PER_DAY } from '../src/lib/customer-emails.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import { visitTime } from '../src/modules/jobs/jobs.emails.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Person = Session & { profileId: string | null };
const TO = 'pat@example.test';
const ZONE = 'America/Chicago';
const START = '2030-01-10T15:00:00.000Z';
const END = '2030-01-10T17:00:00.000Z';

let owner: Session;
let other: Session;
let employee: Person;
let contractor: Person;
let customer: Person;
let customerId: string;

beforeAll(async () => {
  owner = await registerCompany('visit-a');
  other = await registerCompany('visit-b');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  customerId = await insertRow('customers', { company_id: owner.companyId, first_name: 'SECRETNAME', email: TO });
});
afterEach(() => vi.restoreAllMocks());

const email = (id: string, kind = 'visit', s: Session = owner, more: object = {}) =>
  request(app).post(`/jobs/${id}/email`).set(bearer(s)).send({ kind, timeZone: ZONE, ...more });
const patch = (id: string, body: object) => request(app).patch(`/jobs/${id}`).set(bearer(owner)).send(body);
const read = async (id: string, s: Session = owner) => (await request(app).get(`/jobs/${id}`).set(bearer(s))).body.data;

async function make(body: object = {}): Promise<string> {
  const res = await request(app)
    .post('/jobs')
    .set(bearer(owner))
    .send({ customerId, title: 'SECRET TITLE', serviceAddress: 'SECRET ADDRESS', scheduledStart: START, scheduledEnd: END, status: 'scheduled', ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id;
}

describe('the time in an email', () => {
  const at = (start: string, end: string | null = null) => visitTime(new Date(start), end ? new Date(end) : null, ZONE);

  it('is in the given zone, also when the clocks change', () => {
    expect(at(START, END)).toBe('Thursday, January 10, 2030, 9:00 AM to 11:00 AM CST');
    expect(at('2030-07-10T14:00:00Z')).toBe('Wednesday, July 10, 2030, 9:00 AM CDT');
    expect(at(START, START)).toBe('Thursday, January 10, 2030, 9:00 AM CST');
    expect(at('2030-01-11T04:00:00Z', '2030-01-11T08:00:00Z')).toBe(
      'Thursday, January 10, 2030, 10:00 PM to Friday, January 11, 2030, 2:00 AM CST',
    );
  });
});

describe('emailing the visit time', () => {
  it('says booked, then moved, then cancelled, and booked again', async () => {
    const id = await make();
    const booked = await email(id);
    expect(booked.status).toBe(200);
    expect(booked.body.data).toMatchObject({ visitEmailedAt: expect.any(String), visitEmailedStart: START, visitEmailedEnd: END });
    expect(sentEmails.at(-1)).toMatchObject({ to: TO, subject: 'Your visit from visit-a Services' });
    expect(sentEmails.at(-1)!.text).toContain('Thursday, January 10, 2030, 9:00 AM to 11:00 AM CST');
    expect(JSON.stringify(sentEmails.at(-1))).not.toContain('SECRET');

    await email(id);
    expect(sentEmails.at(-1)!.text).toContain('is booked for');

    await patch(id, { scheduledStart: '2030-01-10T16:00:00Z' });
    await email(id);
    expect(sentEmails.at(-1)!.subject).toBe('New time for your visit from visit-a Services');
    expect(sentEmails.at(-1)!.text).toContain('10:00 AM to 11:00 AM CST');

    await patch(id, { status: 'cancelled' });
    const cancelled = await email(id);
    expect(sentEmails.at(-1)!.subject).toBe('Your visit from visit-a Services is cancelled');
    expect(cancelled.body.data).toMatchObject({ visitEmailedAt: expect.any(String), visitEmailedStart: null });

    await patch(id, { status: 'scheduled' });
    await email(id);
    expect(sentEmails.at(-1)!.text).toContain('is booked for');
  });

  it('refuses when there is nothing to tell, or nobody to tell it to', async () => {
    const noEmail = await insertRow('customers', { company_id: owner.companyId, first_name: 'Quiet' });
    const cases: [object, RegExp][] = [
      [{ scheduledStart: null, scheduledEnd: null }, /start time/],
      [{ status: 'completed' }, /completed/],
      [{ scheduledStart: '2020-01-10T15:00:00Z', scheduledEnd: null }, /past/],
      [{ customerId: noEmail }, /no email/],
    ];
    const before = sentEmails.length;
    for (const [body, message] of cases) {
      const res = await email(await make(body));
      expect(res.status).toBe(409);
      expect(res.body.error.message).toMatch(message);
    }
    expect(sentEmails).toHaveLength(before);
  });

  it('starts over with another customer', async () => {
    const id = await make();
    await email(id);
    await email(id, 'on_the_way');
    const changed = await patch(id, { customerId: customer.profileId });
    expect(changed.body.data).toMatchObject({ visitEmailedAt: null, visitEmailedStart: null, visitEmailedEnd: null, onTheWayEmailedAt: null });
  });

  it('is not copied to the next visit of a job that repeats', async () => {
    const id = await make({ repeat: { every: 1, unit: 'week', timeZone: ZONE } });
    await email(id);
    const { nextJobId } = (await patch(id, { status: 'completed' })).body.data;
    expect(await read(nextJobId)).toMatchObject({ visitEmailedAt: null, visitEmailedStart: null });
  });

  it('leaves no trace when the email fails', async () => {
    const id = await make();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValue(new Error('down'));
    const res = await email(id);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('EMAIL_FAILED');
    expect(await read(id)).toMatchObject({ visitEmailedAt: null });
    expect((await pool.query('SELECT 1 FROM customer_emails WHERE document_id = $1', [id])).rowCount).toBe(0);
  });

  it('validates the request', async () => {
    const id = await make();
    for (const body of [{ timeZone: undefined }, { timeZone: 'Nowhere/City' }, { kind: 'other' }, { to: 'x@example.test' }, { companyId: other.companyId }]) {
      expect((await email(id, 'visit', owner, body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe('on my way', () => {
  it('can be sent by staff and by the contractor on the job', async () => {
    const id = await make({ contractorId: contractor.profileId });
    for (const s of [owner, employee, contractor]) {
      const res = await email(id, 'on_the_way', s);
      expect(res.status).toBe(200);
      expect(res.body.data.onTheWayEmailedAt).toEqual(expect.any(String));
      expect(res.text).not.toContain(TO);
    }
    expect(sentEmails.at(-1)).toMatchObject({ to: TO, subject: 'visit-a Services is on the way' });
    expect(JSON.stringify(sentEmails.at(-1))).not.toContain('SECRET');
  });

  it('is refused once the job is over', async () => {
    for (const status of ['completed', 'cancelled']) expect((await email(await make({ status }), 'on_the_way')).status).toBe(409);
  });
});

describe('who may email', () => {
  it('follows the role and the job', async () => {
    const mine = await make({ contractorId: contractor.profileId, customerId: customer.profileId });
    const notMine = await make();
    expect((await email(mine, 'visit', employee)).status).toBe(200);
    expect((await email(mine, 'visit', contractor)).status).toBe(403);
    expect((await email(notMine, 'on_the_way', contractor)).status).toBe(404);
    for (const kind of ['visit', 'on_the_way']) {
      expect((await email(mine, kind, customer)).status).toBe(403);
      expect((await email(mine, kind, other)).status).toBe(404);
    }
    expect((await request(app).post(`/jobs/${mine}/email`).send({ kind: 'visit', timeZone: ZONE })).status).toBe(401);
  });

  it('shows what was sent only to those it is for', async () => {
    const id = await make({ contractorId: contractor.profileId, customerId: customer.profileId });
    await email(id);
    await email(id, 'on_the_way');
    const theirs = await read(id, contractor);
    expect(theirs.onTheWayEmailedAt).toEqual(expect.any(String));
    expect(theirs).not.toHaveProperty('visitEmailedAt');
    expect(Object.keys(await read(id, customer)).filter((k) => /emailed/i.test(k))).toEqual([]);
  });
});

describe('limits', () => {
  const fill = (companyId: string, kind: string, count: number) =>
    pool.query(
      `INSERT INTO customer_emails (company_id, document_id, kind) SELECT $1, gen_random_uuid(), $2 FROM generate_series(1, $3::int)`,
      [companyId, kind, count],
    );

  it('holds for one job', async () => {
    const id = await make();
    for (let i = 0; i < MAX_PER_DOCUMENT_PER_DAY; i++) expect((await email(id)).status).toBe(200);
    expect((await email(id, 'on_the_way')).status).toBe(429);
  });

  it('holds for the company, apart from invoices and quotes', async () => {
    const busy = await registerCompany('visit-busy');
    const theirs = await insertRow('customers', { company_id: busy.companyId, first_name: 'Pat', email: TO });
    const id = await insertRow('jobs', { company_id: busy.companyId, customer_id: theirs, title: 'Job', scheduled_start: START });
    await fill(busy.companyId, 'document', MAX_VISIT_EMAILS_PER_DAY);
    await fill(busy.companyId, 'visit', MAX_VISIT_EMAILS_PER_DAY - 1);
    expect((await email(id, 'visit', busy)).status).toBe(200);
    expect((await email(id, 'visit', busy)).status).toBe(429);
  });
});
