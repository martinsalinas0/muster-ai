import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import {
  PASSWORD,
  app,
  bearer,
  createUserAndLogin,
  login,
  registerCompany,
  uniqueEmail,
  withRefresh,
  type Session,
} from './setup/helpers.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';
const DUPLICATE = { code: 'CONFLICT', message: 'A contractor with this email already exists' };

let ownerA: Session;
let ownerB: Session;

beforeAll(async () => {
  ownerA = await registerCompany('con-a');
  ownerB = await registerCompany('con-b');
});

const post = (s: Session, body: Record<string, unknown>) =>
  request(app).post('/contractors').set(bearer(s)).send(body);

const createContractor = async (s: Session, body: Record<string, unknown> = {}) => {
  const res = await post(s, { firstName: 'Hill Country HVAC', lastName: 'Tester', email: uniqueEmail('con'), ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const patchContractor = (s: Session, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/contractors/${id}`).set(bearer(s)).send(body);

describe('contractors CRUD (owner)', () => {
  it('creates, reads, updates, and deletes a contractor without a login', async () => {
    const email = uniqueEmail('crud');
    const create = await post(ownerA, { firstName: ' Jo ', lastName: 'Star', businessName: ' Lone Star ', email: email.toUpperCase(), trade: 'Drywall', notes: 'Net 30' });
    expect(create.status).toBe(201);
    const c = create.body.data;
    expect(c).toEqual({
      id: expect.any(String),
      userId: null,
      firstName: 'Jo',
      lastName: 'Star',
      businessName: 'Lone Star',
      name: 'Jo Star',
      email,
      phone: null,
      trade: 'Drywall',
      isActive: true,
      notes: 'Net 30',
      expiries: [],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const url = `/contractors/${c.id}`;
    expect((await request(app).get(url).set(bearer(ownerA))).body.data).toEqual(c);

    const patch = await patchContractor(ownerA, c.id, { phone: '512-555-0171', trade: null, isActive: false });
    expect(patch.status).toBe(200);
    expect(patch.body.data).toMatchObject({ phone: '512-555-0171', trade: null, isActive: false, notes: 'Net 30' });

    const del = await request(app).delete(url).set(bearer(ownerA));
    expect(del.body).toEqual({ success: true, data: { id: c.id, deleted: true } });
    expect((await request(app).get(url).set(bearer(ownerA))).status).toBe(404);
  });

  it('deleting a contractor removes the login and keeps their jobs', async () => {
    const email = uniqueEmail('gone');
    const c = await createContractor(ownerA, { account: { email, password: PASSWORD } });
    const { companyId } = ownerA;
    const customer = await pool.query('INSERT INTO customers (company_id, business_name) VALUES ($1, $2) RETURNING id', [
      companyId,
      'C',
    ]);
    const job = await pool.query(
      'INSERT INTO jobs (company_id, customer_id, contractor_id, title) VALUES ($1, $2, $3, $4) RETURNING id',
      [companyId, customer.rows[0].id, c.id, 'Job'],
    );
    expect((await request(app).delete(`/contractors/${c.id}`).set(bearer(ownerA))).status).toBe(200);
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [c.userId])).rowCount).toBe(0);
    const row = await pool.query('SELECT company_id, contractor_id FROM jobs WHERE id = $1', [job.rows[0].id]);
    expect(row.rows).toEqual([{ company_id: companyId, contractor_id: null }]);
  });

  it('returns 404 for an unknown id, 400 for a malformed id, and 401 without a token', async () => {
    expect((await request(app).get(`/contractors/${MISSING}`).set(bearer(ownerA))).status).toBe(404);
    expect((await patchContractor(ownerA, MISSING, { firstName: 'x', lastName: 'Tester' })).status).toBe(404);
    expect((await request(app).delete(`/contractors/${MISSING}`).set(bearer(ownerA))).status).toBe(404);
    expect((await request(app).get('/contractors/nope').set(bearer(ownerA))).status).toBe(400);
    expect((await request(app).get('/contractors')).status).toBe(401);
  });
});

describe('contractor emails', () => {
  it('are unique within a company, ignoring case, but not across companies', async () => {
    const email = uniqueEmail('shared');
    await createContractor(ownerA, { email });
    const dup = await post(ownerA, { firstName: 'Dup', lastName: 'Tester', email: email.toUpperCase() });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toEqual(DUPLICATE);
    expect((await post(ownerB, { firstName: 'Same email, other company', lastName: 'Tester', email })).status).toBe(201);
  });

  it('cannot be changed to one already used in the company', async () => {
    const first = await createContractor(ownerA);
    const second = await createContractor(ownerA);
    const res = await patchContractor(ownerA, second.id, { email: first.email });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual(DUPLICATE);
    const email = uniqueEmail('moved');
    expect((await patchContractor(ownerA, second.id, { email })).body.data.email).toBe(email);
  });
});

describe('contractor logins', () => {
  it('creates a linked login that can sign in', async () => {
    const email = uniqueEmail('portal');
    const c = await createContractor(ownerA, { account: { email, password: PASSWORD } });
    const session = await login(email);
    expect(session.userId).toBe(c.userId);
    const me = await request(app).get('/auth/me').set(bearer(session));
    expect(me.body.data.user.role).toBe('contractor');
    expect(me.body.data.profile).toMatchObject({ type: 'contractor', id: c.id });
    expect(me.body.data.profile).not.toHaveProperty('notes');
  });

  it('rolls back everything when the login or contractor email is taken', async () => {
    const takenLogin = await post(ownerA, {
      firstName: 'Dup login', lastName: 'Tester',
      email: uniqueEmail('c'),
      account: { email: ownerB.email, password: PASSWORD },
    });
    expect(takenLogin.status).toBe(409);
    expect(takenLogin.body.error.message).toBe('Email is already registered');
    expect((await pool.query("SELECT 1 FROM contractors WHERE first_name = 'Dup login'")).rowCount).toBe(0);

    const existing = await createContractor(ownerA);
    const loginEmail = uniqueEmail('orphan');
    const takenContact = await post(ownerA, {
      firstName: 'Dup contact', lastName: 'Tester',
      email: existing.email,
      account: { email: loginEmail, password: PASSWORD },
    });
    expect(takenContact.status).toBe(409);
    expect(takenContact.body.error).toEqual(DUPLICATE);
    expect((await pool.query('SELECT 1 FROM users WHERE email = $1', [loginEmail])).rowCount).toBe(0);
  });

  it('deactivation blocks login and refresh; reactivation restores login', async () => {
    const email = uniqueEmail('off');
    const c = await createContractor(ownerA, { account: { email, password: PASSWORD } });
    const session = await login(email);
    expect((await patchContractor(ownerA, c.id, { isActive: false })).status).toBe(200);

    const denied = await request(app).post('/auth/login').send({ email, password: PASSWORD });
    expect(denied.status).toBe(401);
    expect(denied.body.error.code).toBe('ACCOUNT_DISABLED');
    expect((await request(app).post('/auth/refresh').set(withRefresh(session.refreshToken))).status).toBe(401);

    expect((await patchContractor(ownerA, c.id, { isActive: true })).status).toBe(200);
    await login(email);
  });
});

describe('contractor validation', () => {
  const valid = { businessName: 'A', email: 'valid@example.test' };
  it.each([
    ['missing email', { firstName: 'A', lastName: 'Tester' }],
    ['invalid email', { ...valid, email: 'nope' }],
    ['blank first name', { ...valid, firstName: ' ' }],
    ['only a business name', { businessName: 'A', email: 'valid@example.test' }],
    ['client-supplied companyId', { ...valid, companyId: MISSING }],
    ['client-supplied company_id', { ...valid, company_id: MISSING }],
    ['client-supplied userId', { ...valid, userId: MISSING }],
    ['account with short password', { ...valid, account: { email: 'a@b.test', password: 'short' } }],
  ])('rejects create with %s', async (_label, body) => {
    const res = await post(ownerA, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects invalid updates', async () => {
    const c = await createContractor(ownerA);
    for (const body of [{}, { email: null }, { email: '' }, { isActive: null }, { account: { email: 'a@b.test', password: PASSWORD } }]) {
      expect((await patchContractor(ownerA, c.id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe('contractor listing', () => {
  it('paginates, searches, and filters by isActive', async () => {
    const owner = await registerCompany('con-list');
    await createContractor(owner, { firstName: 'Alpha', lastName: 'Tester', trade: 'Roofing' });
    const bravo = await createContractor(owner, { firstName: 'Bravo', lastName: 'Tester', notes: 'secret-note' });
    await createContractor(owner, { firstName: 'Charlie', lastName: 'Tester' });
    await patchContractor(owner, bravo.id, { isActive: false });

    const list = async (qs: string) => {
      const res = await request(app).get(`/contractors${qs}`).set(bearer(owner));
      expect(res.status).toBe(200);
      return { names: res.body.data.items.map((c: { firstName: string }) => c.firstName), pagination: res.body.data.pagination };
    };
    expect(await list('?page=2&pageSize=2')).toEqual({
      names: ['Alpha'],
      pagination: { page: 2, pageSize: 2, total: 3, totalPages: 2 },
    });
    expect((await list('?isActive=true')).names).toEqual(['Charlie', 'Alpha']);
    expect((await list('?isActive=false')).names).toEqual(['Bravo']);
    expect((await list('?search=roof')).names).toEqual(['Alpha']);
    // Search must not match notes, or contractors could probe hidden text.
    expect((await list('?search=secret-note')).names).toEqual([]);
    expect((await request(app).get('/contractors?isActive=1').set(bearer(owner))).status).toBe(400);
  });
});

describe('contractor permissions', () => {
  let target: { id: string };

  beforeAll(async () => {
    target = await createContractor(ownerA, { notes: 'Someone else' });
  });

  const expectNoWrites = async (s: Session, id: string) => {
    expect((await post(s, { firstName: 'X', lastName: 'Tester', email: uniqueEmail('x') })).status).toBe(403);
    expect((await patchContractor(s, id, { firstName: 'X', lastName: 'Tester' })).status).toBe(403);
    expect((await request(app).delete(`/contractors/${id}`).set(bearer(s))).status).toBe(403);
  };

  it('employees read everything, including notes, but cannot write', async () => {
    const s = await createUserAndLogin(ownerA.companyId, 'employee');
    expect((await request(app).get('/contractors').set(bearer(s))).status).toBe(200);
    const get = await request(app).get(`/contractors/${target.id}`).set(bearer(s));
    expect(get.body.data.notes).toBe('Someone else');
    await expectNoWrites(s, target.id);
  });

  it('contractors see only their own record, without notes, and cannot write', async () => {
    const s = await createUserAndLogin(ownerA.companyId, 'contractor');
    expect((await patchContractor(ownerA, s.profileId!, { notes: 'Often late' })).body.data.notes).toBe('Often late');

    const list = await request(app).get('/contractors').set(bearer(s));
    expect(list.body.data.items.map((c: { id: string }) => c.id)).toEqual([s.profileId]);
    expect(list.body.data.pagination.total).toBe(1);
    expect(list.body.data.items[0]).not.toHaveProperty('notes');
    const own = await request(app).get(`/contractors/${s.profileId}`).set(bearer(s));
    expect(own.status).toBe(200);
    expect(own.body.data).not.toHaveProperty('notes');
    expect((await request(app).get(`/contractors/${target.id}`).set(bearer(s))).status).toBe(404);
    await expectNoWrites(s, s.profileId!);
  });

  it('customers have no access', async () => {
    const s = await createUserAndLogin(ownerA.companyId, 'customer');
    expect((await request(app).get('/contractors').set(bearer(s))).status).toBe(403);
    expect((await request(app).get(`/contractors/${target.id}`).set(bearer(s))).status).toBe(403);
    await expectNoWrites(s, target.id);
  });
});

describe('contractor tenant isolation', () => {
  it("company B cannot read, list, update, deactivate, or delete company A's contractor", async () => {
    const c = await createContractor(ownerA, { firstName: 'Belongs To A', lastName: 'Tester' });
    const url = `/contractors/${c.id}`;

    const get = await request(app).get(url).set(bearer(ownerB));
    expect(get.status).toBe(404);
    expect(get.body.error).toEqual({ code: 'NOT_FOUND', message: 'Contractor not found' });
    const list = await request(app).get('/contractors?pageSize=100').set(bearer(ownerB));
    expect(list.body.data.items.map((x: { id: string }) => x.id)).not.toContain(c.id);
    const search = await request(app).get('/contractors?search=Belongs').set(bearer(ownerB));
    expect(search.body.data.items).toEqual([]);
    expect((await patchContractor(ownerB, c.id, { firstName: 'Hijacked', lastName: 'Tester', isActive: false })).status).toBe(404);
    expect((await request(app).delete(url).set(bearer(ownerB))).status).toBe(404);

    expect((await request(app).get(url).set(bearer(ownerA))).body.data).toEqual(c);
  });
});
