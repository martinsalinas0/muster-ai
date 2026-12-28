import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';
const zone = 'America/Chicago';
type Person = Session & { profileId: string | null };

let owner: Session;
let employee: Person;
let contractor: Person;
let other: Person;
let customer: Person;
let ownerB: Session;

beforeAll(async () => {
  owner = await registerCompany('route-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  other = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  ownerB = await registerCompany('route-b');
});

let next = 0;
/** A day of its own for each test. */
const newDay = () => `2027-03-${String(++next).padStart(2, '0')}`;

/** A job at an hour in Chicago, where it is winter until March 14. */
const job = (day: string, hour: number, extra: Record<string, unknown> = {}) =>
  insertRow('jobs', {
    company_id: owner.companyId,
    customer_id: customer.profileId,
    contractor_id: contractor.profileId,
    title: `At ${hour}`,
    status: 'scheduled',
    service_address: `${hour} Main St`,
    amount_cents: 5000,
    scheduled_start: `${day}T${String(hour).padStart(2, '0')}:00:00-06:00`,
    ...extra,
  });

const get = (s: Session, query: object) =>
  request(app).get(`/routes?${new URLSearchParams({ timeZone: zone, ...query })}`).set(bearer(s));
const save = (s: Session, body: Record<string, unknown>) => request(app).put('/routes').set(bearer(s)).send({ timeZone: zone, ...body });
const ids = (res: request.Response) => {
  expect(res.status).toBe(200);
  return res.body.data.stops.map(({ id }: { id: string }) => id);
};
const theirs = () => ({ contractorId: contractor.profileId! });

describe('the route of a day', () => {
  it('goes by time, for the main person and the crew, without cancelled jobs or other days', async () => {
    const day = newDay();
    const late = await job(day, 23);
    const early = await job(day, 0);
    const helped = await job(day, 9, { contractor_id: null });
    await pool.query('INSERT INTO job_crew (company_id, job_id, contractor_id, position) VALUES ($1, $2, $3, 0)', [owner.companyId, helped, contractor.profileId]);
    await job(day, 10, { status: 'cancelled' });
    await job(day, 11, { contractor_id: other.profileId });
    await job(day, 0, { scheduled_start: `${day}T23:30:00-07:00` });
    const res = await get(owner, { day, ...theirs() });
    expect(ids(res)).toEqual([early, helped, late]);
    expect(res.body.data).toMatchObject({ day, isReordered: false });
    next++;
  });

  it('keeps a changed order, puts a new job in by its time, and drops one that moved', async () => {
    const day = newDay();
    const [a, b, c] = [await job(day, 8), await job(day, 10), await job(day, 14)];
    const saved = await save(employee, { day, ...theirs(), jobIds: [c, a, b] });
    expect(ids(saved)).toEqual([c, a, b]);
    expect(saved.body.data.isReordered).toBe(true);
    expect(ids(await get(contractor, { day }))).toEqual([c, a, b]);
    const start = (await pool.query('SELECT scheduled_start FROM jobs WHERE id = $1', [c])).rows[0].scheduled_start;
    expect(start.toISOString()).toBe(`${day}T20:00:00.000Z`);

    const added = await job(day, 9);
    expect(ids(await get(owner, { day, ...theirs() }))).toEqual([added, c, a, b]);
    const last = await job(day, 16);
    await pool.query(`UPDATE jobs SET scheduled_start = scheduled_start + interval '100 days' WHERE id = $1`, [c]);
    // 9:00 now goes before 10:00, which is the first later one left.
    expect(ids(await get(owner, { day, ...theirs() }))).toEqual([a, added, b, last]);

    const reset = await save(owner, { day, ...theirs(), jobIds: [] });
    expect(ids(reset)).toEqual([a, added, b, last]);
    expect(reset.body.data.isReordered).toBe(false);
  });

  it('gives each person on the same job their own order', async () => {
    const day = newDay();
    const extra = { assigned_employee_id: employee.profileId };
    const [a, b] = [await job(day, 8, extra), await job(day, 10, extra)];
    expect((await save(employee, { day, employeeId: employee.profileId, jobIds: [b, a] })).status).toBe(200);
    expect(ids(await get(owner, { day, employeeId: employee.profileId! }))).toEqual([b, a]);
    expect(ids(await get(contractor, { day }))).toEqual([a, b]);
  });

  it('shows a contractor only their own day, without prices', async () => {
    const day = newDay();
    const [mine, second] = [await job(day, 8), await job(day, 9)];
    await job(day, 10, { contractor_id: other.profileId });
    const res = await get(contractor, { day });
    expect(ids(res)).toEqual([mine, second]);
    expect(res.body.data.stops[0]).not.toHaveProperty('amountCents');
    expect(res.body.data.stops[0]).not.toHaveProperty('crew');
    expect(ids(await save(contractor, { day, jobIds: [second, mine] }))).toEqual([second, mine]);
    expect(ids(await get(contractor, { day, ...theirs() }))).toEqual([second, mine]);
    for (const whose of [{ contractorId: other.profileId! }, { employeeId: employee.profileId! }]) {
      expect((await get(contractor, { day, ...whose })).status).toBe(404);
      expect((await save(contractor, { day, ...whose, jobIds: [] })).status).toBe(404);
    }
  });

  it('is not for customers', async () => {
    const day = newDay();
    expect((await get(customer, { day })).status).toBe(403);
    expect((await save(customer, { day, jobIds: [] })).status).toBe(403);
    expect((await request(app).get(`/routes?day=${day}`)).status).toBe(401);
  });

  it('validates input', async () => {
    const day = newDay();
    const a = await job(day, 8);
    const elsewhere = await job(newDay(), 8);
    const cancelled = await job(day, 9, { status: 'cancelled' });
    const both = { ...theirs(), employeeId: employee.profileId! };
    for (const query of [{ day }, { day, ...both }, { day: '2027-02-30', ...theirs() }, { day, ...theirs(), timeZone: 'Nowhere' }, { day, contractorId: 'x' }, { day, ...theirs(), companyId: MISSING }]) {
      expect((await get(owner, query)).status).toBe(400);
    }
    for (const jobIds of [undefined, 'x', ['x'], [a, a]]) {
      expect((await save(owner, { day, ...theirs(), jobIds })).status).toBe(400);
    }
    for (const jobId of [MISSING, elsewhere, cancelled]) {
      const res = await save(owner, { day, ...theirs(), jobIds: [a, jobId] });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_REFERENCE');
    }
    expect((await get(owner, { day, contractorId: MISSING })).status).toBe(404);
  });

  it("is out of another company's reach", async () => {
    const day = newDay();
    const a = await job(day, 8);
    await save(owner, { day, ...theirs(), jobIds: [a] });
    expect((await get(ownerB, { day, ...theirs() })).status).toBe(404);
    expect((await get(ownerB, { day, employeeId: employee.profileId! })).status).toBe(404);
    expect((await save(ownerB, { day, ...theirs(), jobIds: [] })).status).toBe(404);
    const contractorB = await createUserAndLogin(ownerB.companyId, 'contractor');
    expect((await save(ownerB, { day, contractorId: contractorB.profileId, jobIds: [a] })).status).toBe(422);
    expect((await save(contractorB, { day, jobIds: [a] })).status).toBe(422);
    expect((await get(owner, { day, ...theirs() })).body.data.isReordered).toBe(true);
  });

  it('goes away with the job or the person', async () => {
    const day = newDay();
    const leaver = await createUserAndLogin(owner.companyId, 'contractor');
    const extra = { contractor_id: leaver.profileId };
    const [a, b] = [await job(day, 8, extra), await job(day, 9, extra)];
    await save(owner, { day, contractorId: leaver.profileId, jobIds: [b, a] });
    const left = async () => (await pool.query('SELECT 1 FROM route_stops WHERE contractor_id = $1', [leaver.profileId])).rowCount;
    expect((await request(app).delete(`/jobs/${a}`).set(bearer(owner))).status).toBe(200);
    expect(await left()).toBe(1);
    expect((await request(app).delete(`/contractors/${leaver.profileId}`).set(bearer(owner))).status).toBe(200);
    expect(await left()).toBe(0);
  });
});
