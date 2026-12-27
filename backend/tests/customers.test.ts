import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { PASSWORD, app, bearer, createUserAndLogin, registerCompany, uniqueEmail, type Session } from './setup/helpers.ts';

let ownerA: Session;
let ownerB: Session;

beforeAll(async () => {
  ownerA = await registerCompany('cust-a');
  ownerB = await registerCompany('cust-b');
});

const createCustomer = async (s: Session, body: Record<string, unknown> = {}) => {
  const res = await request(app)
    .post('/customers')
    .set(bearer(s))
    .send({ firstName: 'Jane', lastName: 'Homeowner', ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const insertJob = (companyId: string, customerId: string) =>
  pool.query('INSERT INTO jobs (company_id, customer_id, title) VALUES ($1, $2, $3)', [companyId, customerId, 'Job']);

describe('customers CRUD (owner)', () => {
  it('creates, reads, updates, and deletes a customer', async () => {
    const create = await request(app)
      .post('/customers')
      .set(bearer(ownerA))
      .send({
        firstName: '  Olivia ',
        lastName: ' Chen',
        email: 'Olivia@Example.test',
        phone: '512-555-0101',
        addressLine1: '1407 Barton Hills Dr',
        city: 'Austin',
        state: 'TX',
        postalCode: '78704',
        notes: '',
      });
    expect(create.status).toBe(201);
    const c = create.body.data;
    expect(c).toMatchObject({
      id: expect.any(String),
      userId: null,
      firstName: 'Olivia',
      lastName: 'Chen',
      businessName: null,
      name: 'Olivia Chen',
      email: 'olivia@example.test',
      addressLine1: '1407 Barton Hills Dr',
      addressLine2: null,
      notes: null,
    });
    expect(c).not.toHaveProperty('companyId');
    expect(c).not.toHaveProperty('company_id');

    const get = await request(app).get(`/customers/${c.id}`).set(bearer(ownerA));
    expect(get.status).toBe(200);
    expect(get.body.data.id).toBe(c.id);

    const patch = await request(app)
      .patch(`/customers/${c.id}`)
      .set(bearer(ownerA))
      .send({ phone: '512-555-9999', addressLine1: null });
    expect(patch.status).toBe(200);
    expect(patch.body.data).toMatchObject({ phone: '512-555-9999', addressLine1: null, name: 'Olivia Chen' });

    const del = await request(app).delete(`/customers/${c.id}`).set(bearer(ownerA));
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ success: true, data: { id: c.id, deleted: true } });
    expect((await request(app).get(`/customers/${c.id}`).set(bearer(ownerA))).status).toBe(404);
  });

  it('returns 404 for an unknown id and 400 for a malformed id', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await request(app).get(`/customers/${missing}`).set(bearer(ownerA))).status).toBe(404);
    expect((await request(app).patch(`/customers/${missing}`).set(bearer(ownerA)).send({ businessName: 'x' })).status).toBe(404);
    expect((await request(app).delete(`/customers/${missing}`).set(bearer(ownerA))).status).toBe(404);
    const bad = await request(app).get('/customers/not-a-uuid').set(bearer(ownerA));
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/customers')).status).toBe(401);
    expect((await request(app).post('/customers').send({ businessName: 'x' })).status).toBe(401);
  });
});

describe('customer login accounts', () => {
  it('creates a linked customer login that can sign in', async () => {
    const email = uniqueEmail('portal');
    const c = await createCustomer(ownerA, { businessName: 'Portal User', account: { email, password: PASSWORD } });
    expect(c.userId).toEqual(expect.any(String));
    expect(c.email).toBe(email);

    const login = await request(app).post('/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.user).toMatchObject({ role: 'customer', companyId: ownerA.companyId });
    const me = await request(app).get('/auth/me').set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(me.body.data.profile).toMatchObject({ type: 'customer', id: c.id });
  });

  it('rejects an account email that is already registered and creates nothing', async () => {
    const before = (await pool.query('SELECT count(*)::int AS n FROM customers')).rows[0].n;
    const res = await request(app)
      .post('/customers')
      .set(bearer(ownerA))
      .send({ businessName: 'Dup', account: { email: ownerB.email, password: PASSWORD } });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: 'CONFLICT', message: 'Email is already registered' });
    expect((await pool.query('SELECT count(*)::int AS n FROM customers')).rows[0].n).toBe(before);
  });

  it('deleting a customer also deletes its login', async () => {
    const email = uniqueEmail('gone');
    const c = await createCustomer(ownerA, { businessName: 'Leaving', account: { email, password: PASSWORD } });
    expect((await request(app).delete(`/customers/${c.id}`).set(bearer(ownerA))).status).toBe(200);
    expect((await request(app).post('/auth/login').send({ email, password: PASSWORD })).status).toBe(401);
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [c.userId])).rowCount).toBe(0);
  });
});

describe('customer deletion rules', () => {
  it('refuses to delete a customer that has jobs', async () => {
    const c = await createCustomer(ownerA, { businessName: 'Has Jobs' });
    await insertJob(ownerA.companyId, c.id);
    const res = await request(app).delete(`/customers/${c.id}`).set(bearer(ownerA));
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: 'CONFLICT', message: 'Customer has jobs and cannot be deleted' });
    expect((await request(app).get(`/customers/${c.id}`).set(bearer(ownerA))).status).toBe(200);
  });
});

describe('customer validation', () => {
  it.each([
    ['missing name', {}],
    ['blank name', { firstName: '   ', lastName: ' ', businessName: '' }],
    ['no last name', { firstName: 'A' }],
    ['one name in place of its parts', { name: 'A B' }],
    ['invalid email', { businessName: 'A', email: 'nope' }],
    ['too-long name', { businessName: 'x'.repeat(201) }],
    ['client-supplied company_id', { businessName: 'A', company_id: '00000000-0000-4000-8000-000000000000' }],
    ['client-supplied companyId', { businessName: 'A', companyId: '00000000-0000-4000-8000-000000000000' }],
    ['client-supplied userId', { businessName: 'A', userId: '00000000-0000-4000-8000-000000000000' }],
    ['account with short password', { businessName: 'A', account: { email: 'a@b.test', password: 'short' } }],
    ['non-string field', { businessName: 'A', phone: 12345 }],
  ])('rejects create with %s', async (_label, body) => {
    const res = await request(app).post('/customers').set(bearer(ownerA)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an empty update and an update that tries to add an account', async () => {
    const c = await createCustomer(ownerA);
    for (const body of [{}, { account: { email: 'x@y.test', password: PASSWORD } }, { firstName: '' }, { lastName: null }, { name: 'A B' }]) {
      const res = await request(app).patch(`/customers/${c.id}`).set(bearer(ownerA)).send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it.each([
    ['pageSize over 100', '?pageSize=101'],
    ['page 0', '?page=0'],
    ['non-numeric page', '?page=abc'],
    ['unknown query param', '?companyId=abc'],
  ])('rejects list with %s', async (_label, qs) => {
    const res = await request(app).get(`/customers${qs}`).set(bearer(ownerA));
    expect(res.status).toBe(400);
  });
});

describe('NUL characters', () => {
  it('returns 400, not 500, for a NUL in a body field or in search', async () => {
    const create = await request(app).post('/customers').set(bearer(ownerA)).send({ businessName: 'a\u0000b' });
    expect(create.status).toBe(400);
    expect(create.body.error.code).toBe('BAD_REQUEST');
    const list = await request(app).get('/customers?search=a%00b').set(bearer(ownerA));
    expect(list.status).toBe(400);
    expect(list.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('customer listing', () => {
  let owner: Session;
  const names = ['Alpha Avenue', 'Bravo Boulevard', 'Charlie Court', 'Delta Drive', '100% Pure Water Co'];

  beforeAll(async () => {
    owner = await registerCompany('cust-list');
    for (const name of names) await createCustomer(owner, { businessName: name });
  });

  it('paginates newest first with totals', async () => {
    const res = await request(app).get('/customers?page=2&pageSize=2').set(bearer(owner));
    expect(res.status).toBe(200);
    expect(res.body.data.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(res.body.data.items.map((c: { name: string }) => c.name)).toEqual(['Charlie Court', 'Bravo Boulevard']);
  });

  it('defaults to page 1 with 20 per page', async () => {
    const res = await request(app).get('/customers').set(bearer(owner));
    expect(res.body.data.pagination).toEqual({ page: 1, pageSize: 20, total: 5, totalPages: 1 });
    expect(res.body.data.items[0].name).toBe('100% Pure Water Co');
  });

  it('returns an empty page past the end', async () => {
    const res = await request(app).get('/customers?page=9&pageSize=2').set(bearer(owner));
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.pagination.total).toBe(5);
  });

  it('searches by name, treating wildcards literally', async () => {
    const res = await request(app).get('/customers?search=drive').set(bearer(owner));
    expect(res.body.data.items.map((c: { name: string }) => c.name)).toEqual(['Delta Drive']);
    const pct = await request(app).get(`/customers?search=${encodeURIComponent('%')}`).set(bearer(owner));
    expect(pct.body.data.items.map((c: { name: string }) => c.name)).toEqual(['100% Pure Water Co']);
  });
});

describe('customer permissions', () => {
  let owner: Session;
  let customerId: string;

  beforeAll(async () => {
    owner = await registerCompany('cust-perm');
    customerId = (await createCustomer(owner, { businessName: 'Someone Else' })).id;
  });

  it('employees can list and read but not create, update, or delete', async () => {
    const emp = await createUserAndLogin(owner.companyId, 'employee');
    expect((await request(app).get('/customers').set(bearer(emp))).status).toBe(200);
    expect((await request(app).get(`/customers/${customerId}`).set(bearer(emp))).status).toBe(200);
    expect((await request(app).post('/customers').set(bearer(emp)).send({ businessName: 'By employee' })).status).toBe(403);
    expect((await request(app).patch(`/customers/${customerId}`).set(bearer(emp)).send({ businessName: 'x' })).status).toBe(403);
    const del = await request(app).delete(`/customers/${customerId}`).set(bearer(emp));
    expect(del.status).toBe(403);
    expect(del.body.error.code).toBe('FORBIDDEN');
  });

  it('contractors have no access to customers', async () => {
    const k = await createUserAndLogin(owner.companyId, 'contractor');
    expect((await request(app).get('/customers').set(bearer(k))).status).toBe(403);
    expect((await request(app).get(`/customers/${customerId}`).set(bearer(k))).status).toBe(403);
    expect((await request(app).post('/customers').set(bearer(k)).send({ businessName: 'x' })).status).toBe(403);
    expect((await request(app).patch(`/customers/${customerId}`).set(bearer(k)).send({ businessName: 'x' })).status).toBe(403);
    expect((await request(app).delete(`/customers/${customerId}`).set(bearer(k))).status).toBe(403);
  });

  it('customers only see their own record and cannot write', async () => {
    const cu = await createUserAndLogin(owner.companyId, 'customer');
    const list = await request(app).get('/customers').set(bearer(cu));
    expect(list.status).toBe(200);
    expect(list.body.data.items.map((c: { id: string }) => c.id)).toEqual([cu.profileId]);
    expect(list.body.data.pagination.total).toBe(1);

    expect((await request(app).get(`/customers/${cu.profileId}`).set(bearer(cu))).status).toBe(200);
    // Another customer in the same company looks like it does not exist.
    expect((await request(app).get(`/customers/${customerId}`).set(bearer(cu))).status).toBe(404);

    expect((await request(app).post('/customers').set(bearer(cu)).send({ businessName: 'x' })).status).toBe(403);
    expect((await request(app).patch(`/customers/${cu.profileId}`).set(bearer(cu)).send({ businessName: 'x' })).status).toBe(403);
    expect((await request(app).delete(`/customers/${cu.profileId}`).set(bearer(cu))).status).toBe(403);
  });
});

describe('customer notes are internal', () => {
  it('hides notes from the customer but not from owners and admins', async () => {
    const owner = await registerCompany('cust-notes');
    const cu = await createUserAndLogin(owner.companyId, 'customer');
    const admin = await createUserAndLogin(owner.companyId, 'admin');
    const url = `/customers/${cu.profileId}`;
    expect((await request(app).patch(url).set(bearer(owner)).send({ notes: 'Slow payer' })).status).toBe(200);

    const own = await request(app).get(url).set(bearer(cu));
    expect(own.status).toBe(200);
    expect(own.body.data).not.toHaveProperty('notes');
    const ownList = await request(app).get('/customers').set(bearer(cu));
    expect(ownList.body.data.items).toHaveLength(1);
    expect(ownList.body.data.items[0]).not.toHaveProperty('notes');
    const me = await request(app).get('/auth/me').set(bearer(cu));
    expect(me.body.data.profile).not.toHaveProperty('notes');

    for (const s of [owner, admin]) {
      expect((await request(app).get(url).set(bearer(s))).body.data.notes).toBe('Slow payer');
      expect((await request(app).get('/customers').set(bearer(s))).body.data.items[0].notes).toBe('Slow payer');
    }
  });
});

describe('customer tenant isolation', () => {
  let customerA: { id: string; name: string };

  beforeAll(async () => {
    customerA = await createCustomer(ownerA, { businessName: 'Belongs To A', notes: 'original' });
  });

  it("company B cannot read company A's customer", async () => {
    const res = await request(app).get(`/customers/${customerA.id}`).set(bearer(ownerB));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Customer not found' } });
  });

  it("company B's list never includes company A's customers", async () => {
    const res = await request(app).get('/customers?pageSize=100').set(bearer(ownerB));
    expect(res.body.data.items.map((c: { id: string }) => c.id)).not.toContain(customerA.id);
    const search = await request(app).get('/customers?search=Belongs').set(bearer(ownerB));
    expect(search.body.data.items).toEqual([]);
  });

  it("company B cannot update company A's customer", async () => {
    const res = await request(app).patch(`/customers/${customerA.id}`).set(bearer(ownerB)).send({ notes: 'hijacked' });
    expect(res.status).toBe(404);
    const row = await pool.query('SELECT notes FROM customers WHERE id = $1', [customerA.id]);
    expect(row.rows[0].notes).toBe('original');
  });

  it("company B cannot delete company A's customer", async () => {
    expect((await request(app).delete(`/customers/${customerA.id}`).set(bearer(ownerB))).status).toBe(404);
    expect((await pool.query('SELECT 1 FROM customers WHERE id = $1', [customerA.id])).rowCount).toBe(1);
  });

  it('a customer created by company B belongs to company B regardless of the body', async () => {
    const res = await request(app).post('/customers').set(bearer(ownerB)).send({ businessName: 'Mine' });
    const row = await pool.query('SELECT company_id FROM customers WHERE id = $1', [res.body.data.id]);
    expect(row.rows[0].company_id).toBe(ownerB.companyId);
  });
});
