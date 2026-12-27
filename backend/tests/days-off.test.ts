import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;
let theirs: Member;

beforeAll(async () => {
  owner = await registerCompany('off-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('off-b');
  theirs = await createUserAndLogin(other.companyId, 'employee');
});

const list = (s: Session, query: Record<string, string> = {}) => request(app).get('/days-off').query(query).set(bearer(s));
const add = (s: Session, body: Record<string, unknown>) => request(app).post('/days-off').set(bearer(s)).send(body);
const remove = (s: Session, id: string) => request(app).delete(`/days-off/${id}`).set(bearer(s));

describe('days off', () => {
  it('adds, finds by day and person, and deletes', async () => {
    const a = await add(owner, { employeeId: employee.profileId, startsOn: '2027-03-10', endsOn: '2027-03-12' });
    expect(a.status).toBe(201);
    expect(a.body.data).toEqual({
      id: expect.any(String), employeeId: employee.profileId, contractorId: null, personName: 'Test employee', startsOn: '2027-03-10', endsOn: '2027-03-12',
    });
    const b = await add(admin, { contractorId: contractor.profileId, startsOn: '2027-03-01', endsOn: '2027-03-01' });
    expect(b.body.data.personName).toBe('Test contractor');
    const ids = async (query: Record<string, string>, who: Session = owner) => {
      const { items, pagination } = (await list(who, query)).body.data;
      expect(pagination.total).toBe(items.length);
      return items.map((i: { id: string }) => i.id);
    };
    const [first, second] = [b.body.data.id, a.body.data.id];
    expect(await ids({}, employee)).toEqual([first, second]);
    // The first and last day both count.
    expect(await ids({ from: '2027-03-12', to: '2027-03-20' })).toEqual([second]);
    expect(await ids({ from: '2027-03-02', to: '2027-03-10' })).toEqual([second]);
    expect(await ids({ from: '2027-03-13' })).toEqual([]);
    expect(await ids({ to: '2027-03-09' })).toEqual([first]);
    expect(await ids({ contractorId: contractor.profileId! })).toEqual([first]);
    expect(await ids({}, other)).toEqual([]);

    await pool.query('UPDATE contractors SET is_active = false WHERE id = $1', [contractor.profileId]);
    expect(await ids({})).toEqual([second]);
    expect(await ids({ contractorId: contractor.profileId! })).toEqual([first]);

    expect((await remove(admin, first)).body.data).toEqual({ id: first, deleted: true });
    expect((await remove(admin, first)).status).toBe(404);
    expect((await remove(owner, second)).status).toBe(200);
  });

  it('is changed by owners and admins, and seen by employees too', async () => {
    const body = { employeeId: employee.profileId, startsOn: '2027-01-01', endsOn: '2027-01-01' };
    const { id } = (await add(owner, body)).body.data;
    expect((await list(employee)).status).toBe(200);
    expect((await add(employee, body)).status).toBe(403);
    expect((await remove(employee, id)).status).toBe(403);
    for (const who of [contractor, customer]) {
      expect([(await list(who)).status, (await add(who, body)).status, (await remove(who, id)).status]).toEqual([403, 403, 403]);
    }
    expect((await request(app).get('/days-off')).status).toBe(401);
    expect((await remove(other, id)).status).toBe(404);
  });

  it('refuses another company’s people like missing ones', async () => {
    const days = { startsOn: '2027-01-01', endsOn: '2027-01-01' };
    const foreign = await add(owner, { employeeId: theirs.profileId, ...days });
    const missing = await add(owner, { employeeId: '00000000-0000-4000-8000-000000000000', ...days });
    expect(foreign.status).toBe(422);
    expect(foreign.body).toEqual(missing.body);
  });

  it('refuses what makes no sense', async () => {
    const good = { employeeId: employee.profileId, startsOn: '2027-01-10', endsOn: '2027-01-12' };
    for (const change of [
      { endsOn: '2027-01-09' }, { endsOn: '2028-01-11' }, { startsOn: '2027-02-30' }, { employeeId: undefined },
      { contractorId: contractor.profileId }, { reason: 'sick' }, { company_id: other.companyId },
    ]) {
      expect((await add(owner, { ...good, ...change })).status, JSON.stringify(change)).toBe(400);
    }
  });
});
