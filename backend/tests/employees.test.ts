import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { insertRefreshToken } from '../src/modules/auth/auth.repo.ts';
import { generateRefreshToken } from '../src/lib/tokens.ts';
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

let ownerA: Session;
let ownerB: Session;

beforeAll(async () => {
  ownerA = await registerCompany('emp-a');
  ownerB = await registerCompany('emp-b');
});

const createEmployee = async (s: Session, body: Record<string, unknown> = {}) => {
  const res = await request(app)
    .post('/employees')
    .set(bearer(s))
    .send({ firstName: 'Marcus', lastName: 'Reyes', email: uniqueEmail('emp'), password: PASSWORD, ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const patchEmployee = (s: Session, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/employees/${id}`).set(bearer(s)).send(body);

describe('employees CRUD (owner)', () => {
  it('creates, reads, updates, and deletes an employee with a login', async () => {
    const email = uniqueEmail('crud');
    const create = await request(app)
      .post('/employees')
      .set(bearer(ownerA))
      .send({ firstName: ' Priya ', lastName: ' Natarajan ', email: email.toUpperCase(), password: PASSWORD, jobTitle: 'Dispatcher' });
    expect(create.status).toBe(201);
    const e = create.body.data;
    expect(e).toEqual({
      id: expect.any(String),
      userId: expect.any(String),
      firstName: 'Priya',
      lastName: 'Natarajan',
      name: 'Priya Natarajan',
      email,
      role: 'employee',
      phone: null,
      jobTitle: 'Dispatcher',
      isActive: true,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    const session = await login(email);
    expect(session.companyId).toBe(ownerA.companyId);
    const me = await request(app).get('/auth/me').set(bearer(session));
    expect(me.body.data.user.role).toBe('employee');
    expect(me.body.data.profile).toMatchObject({ type: 'employee', id: e.id });

    const get = await request(app).get(`/employees/${e.id}`).set(bearer(ownerA));
    expect(get.status).toBe(200);
    expect(get.body.data).toEqual(e);

    const patch = await patchEmployee(ownerA, e.id, { phone: '512-555-0142', jobTitle: null });
    expect(patch.status).toBe(200);
    expect(patch.body.data).toMatchObject({ phone: '512-555-0142', jobTitle: null, name: 'Priya Natarajan', email });

    const del = await request(app).delete(`/employees/${e.id}`).set(bearer(ownerA));
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ success: true, data: { id: e.id, deleted: true } });
    expect((await request(app).get(`/employees/${e.id}`).set(bearer(ownerA))).status).toBe(404);
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [e.userId])).rowCount).toBe(0);
    expect((await request(app).post('/auth/login').send({ email, password: PASSWORD })).status).toBe(401);
  });

  it('deleting an employee keeps their jobs, unassigned', async () => {
    const e = await createEmployee(ownerA);
    const { companyId } = ownerA;
    const customer = await pool.query('INSERT INTO customers (company_id, business_name) VALUES ($1, $2) RETURNING id', [
      companyId,
      'C',
    ]);
    const job = await pool.query(
      'INSERT INTO jobs (company_id, customer_id, assigned_employee_id, title) VALUES ($1, $2, $3, $4) RETURNING id',
      [companyId, customer.rows[0].id, e.id, 'Job'],
    );
    expect((await request(app).delete(`/employees/${e.id}`).set(bearer(ownerA))).status).toBe(200);
    const row = await pool.query('SELECT company_id, assigned_employee_id FROM jobs WHERE id = $1', [job.rows[0].id]);
    expect(row.rows).toEqual([{ company_id: companyId, assigned_employee_id: null }]);
  });

  it('rejects an email that is already registered and creates nothing', async () => {
    const count = async () => (await pool.query('SELECT count(*)::int AS n FROM employees')).rows[0].n;
    const before = await count();
    const res = await request(app)
      .post('/employees')
      .set(bearer(ownerA))
      .send({ firstName: 'Dup', lastName: 'Tester', email: ownerB.email, password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: 'CONFLICT', message: 'Email is already registered' });
    expect(await count()).toBe(before);
  });

  it('returns 404 for an unknown id, 400 for a malformed id, and 401 without a token', async () => {
    expect((await request(app).get(`/employees/${MISSING}`).set(bearer(ownerA))).status).toBe(404);
    expect((await patchEmployee(ownerA, MISSING, { firstName: 'x', lastName: 'Tester' })).status).toBe(404);
    expect((await request(app).delete(`/employees/${MISSING}`).set(bearer(ownerA))).status).toBe(404);
    expect((await request(app).get('/employees/nope').set(bearer(ownerA))).status).toBe(400);
    expect((await request(app).get('/employees')).status).toBe(401);
  });
});

describe('employee deactivation', () => {
  it('blocks login and refresh, and reactivation restores login only', async () => {
    const e = await createEmployee(ownerA);
    const session = await login(e.email);

    const off = await patchEmployee(ownerA, e.id, { isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.data.isActive).toBe(false);

    const denied = await request(app).post('/auth/login').send({ email: e.email, password: PASSWORD });
    expect(denied.status).toBe(401);
    expect(denied.body.error).toEqual({ code: 'ACCOUNT_DISABLED', message: 'This account has been deactivated' });
    expect(denied.headers['set-cookie']).toBeUndefined();
    // A wrong password does not reveal that the account is deactivated.
    const wrong = await request(app).post('/auth/login').send({ email: e.email, password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error).toEqual({ code: 'UNAUTHORIZED', message: 'Invalid email or password' });
    expect((await request(app).post('/auth/refresh').set(withRefresh(session.refreshToken))).status).toBe(401);

    expect((await patchEmployee(ownerA, e.id, { isActive: true })).status).toBe(200);
    await login(e.email);
    expect((await request(app).post('/auth/refresh').set(withRefresh(session.refreshToken))).status).toBe(401);
  });

  it('refuses a live refresh token issued by a login that raced with deactivation', async () => {
    const e = await createEmployee(ownerA);
    expect((await patchEmployee(ownerA, e.id, { isActive: false })).status).toBe(200);
    const { token, hash } = generateRefreshToken();
    await insertRefreshToken(pool, ownerA.companyId, {
      userId: e.userId,
      tokenHash: hash,
      familyId: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const res = await request(app).post('/auth/refresh').set(withRefresh(token));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
    const row = await pool.query('SELECT revoked_at FROM refresh_tokens WHERE token_hash = $1', [hash]);
    expect(row.rows[0].revoked_at).not.toBeNull();
  });

  it('other updates leave sessions alone', async () => {
    const e = await createEmployee(ownerA);
    const session = await login(e.email);
    expect((await patchEmployee(ownerA, e.id, { phone: '1' })).status).toBe(200);
    expect((await request(app).post('/auth/refresh').set(withRefresh(session.refreshToken))).status).toBe(200);
  });
});

describe('employee validation', () => {
  const valid = { firstName: 'A', lastName: 'Tester', email: 'valid@example.test', password: PASSWORD };
  it.each([
    ['missing email', { firstName: 'A', lastName: 'Tester', password: PASSWORD }],
    ['missing password', { firstName: 'A', lastName: 'Tester', email: 'valid@example.test' }],
    ['short password', { ...valid, password: 'short' }],
    ['blank first name', { ...valid, firstName: ' ' }],
    ['no last name', { firstName: 'A', email: 'valid@example.test', password: PASSWORD }],
    ['a business name', { ...valid, businessName: 'A' }],
    ['client-supplied companyId', { ...valid, companyId: MISSING }],
    ['client-supplied company_id', { ...valid, company_id: MISSING }],
    ['client-supplied role', { ...valid, role: 'owner' }],
  ])('rejects create with %s', async (_label, body) => {
    const res = await request(app).post('/employees').set(bearer(ownerA)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects empty updates and updates to fields that cannot change', async () => {
    const e = await createEmployee(ownerA);
    for (const body of [{}, { email: 'new@example.test' }, { password: PASSWORD }, { isActive: 'false' }, { userId: MISSING }]) {
      expect((await patchEmployee(ownerA, e.id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe('employee listing', () => {
  it('paginates, searches, and filters by isActive', async () => {
    const owner = await registerCompany('emp-list');
    await createEmployee(owner, { firstName: 'Alpha', lastName: 'Tester', jobTitle: 'Plumber' });
    const bravo = await createEmployee(owner, { firstName: 'Bravo', lastName: 'Tester' });
    await createEmployee(owner, { firstName: 'Charlie', lastName: 'Tester' });
    await patchEmployee(owner, bravo.id, { isActive: false });

    const list = async (qs: string) => {
      const res = await request(app).get(`/employees${qs}`).set(bearer(owner));
      expect(res.status).toBe(200);
      return { names: res.body.data.items.map((e: { firstName: string }) => e.firstName), pagination: res.body.data.pagination };
    };
    expect(await list('?page=2&pageSize=2')).toEqual({
      names: ['Alpha'],
      pagination: { page: 2, pageSize: 2, total: 3, totalPages: 2 },
    });
    expect((await list('?isActive=true')).names).toEqual(['Charlie', 'Alpha']);
    expect((await list('?isActive=false')).names).toEqual(['Bravo']);
    expect((await list('?search=plumb')).names).toEqual(['Alpha']);
    expect((await list(`?search=${encodeURIComponent(bravo.email)}`)).names).toEqual(['Bravo']);
    expect((await list('?search=bravo&isActive=true')).names).toEqual([]);
    expect((await request(app).get('/employees?isActive=yes').set(bearer(owner))).status).toBe(400);
  });
});

describe('employee permissions', () => {
  it('employees read the directory; only owners write; contractors and customers have no access', async () => {
    const target = await createEmployee(ownerA);
    const url = `/employees/${target.id}`;
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      const s = await createUserAndLogin(ownerA.companyId, role);
      const read = role === 'employee' ? 200 : 403;
      expect((await request(app).get('/employees').set(bearer(s))).status, role).toBe(read);
      expect((await request(app).get(url).set(bearer(s))).status, role).toBe(read);
      const body = { firstName: 'X', lastName: 'Tester', email: uniqueEmail('x'), password: PASSWORD };
      expect((await request(app).post('/employees').set(bearer(s)).send(body)).status, role).toBe(403);
      expect((await patchEmployee(s, target.id, { firstName: 'X', lastName: 'Tester' })).status, role).toBe(403);
      expect((await request(app).delete(url).set(bearer(s))).status, role).toBe(403);
    }
  });
});

describe('employee tenant isolation', () => {
  it("company B cannot read, list, update, deactivate, or delete company A's employee", async () => {
    const e = await createEmployee(ownerA, { firstName: 'Belongs To A', lastName: 'Tester' });
    const session = await login(e.email);
    const url = `/employees/${e.id}`;

    const get = await request(app).get(url).set(bearer(ownerB));
    expect(get.status).toBe(404);
    expect(get.body.error).toEqual({ code: 'NOT_FOUND', message: 'Employee not found' });
    const list = await request(app).get('/employees?pageSize=100').set(bearer(ownerB));
    expect(list.body.data.items).toEqual([]);
    const search = await request(app).get('/employees?search=Belongs').set(bearer(ownerB));
    expect(search.body.data.pagination.total).toBe(0);
    expect((await patchEmployee(ownerB, e.id, { firstName: 'Hijacked', lastName: 'Tester', isActive: false })).status).toBe(404);
    expect((await request(app).delete(url).set(bearer(ownerB))).status).toBe(404);

    const after = await request(app).get(url).set(bearer(ownerA));
    expect(after.body.data).toEqual(e);
    expect((await request(app).post('/auth/refresh').set(withRefresh(session.refreshToken))).status).toBe(200);
  });
});
