import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customerId: string;
let jobId: string;

const ADDRESS = { addressLine1: '1 Oak St', addressLine2: null, city: 'Austin', state: 'TX', postalCode: '78704' };
const PARTS = {
  phone: { phone: '512-555-0101' },
  email: { email: 'jane@example.test' },
  address: ADDRESS,
  notes: { notes: 'Gate code 4410' },
};
const HIDDEN = Object.keys({ ...PARTS.phone, ...PARTS.email, ...PARTS.address, ...PARTS.notes });

beforeEach(async () => {
  owner = await registerCompany('access');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  const made = await request(app)
    .post('/customers')
    .set(bearer(owner))
    .send({ firstName: 'Jane', lastName: 'Doe', ...PARTS.phone, ...PARTS.email, ...PARTS.address, ...PARTS.notes });
  customerId = made.body.data.id;
  jobId = await insertRow('jobs', {
    company_id: owner.companyId,
    customer_id: customerId,
    contractor_id: contractor.profileId,
    title: 'Job',
  });
});

const read = (s: Session, path: string) => request(app).get(path).set(bearer(s));
const change = (s: Session, role: string, body: Record<string, unknown>) =>
  request(app).patch(`/customer-access/${role}`).set(bearer(s)).send(body);

const only = (seen: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(Object.entries(seen).filter(([key]) => keys.includes(key)));

/** The switchable fields an employee gets, which must match between the list and the record. */
async function employeeSees() {
  const one = only((await read(employee, `/customers/${customerId}`)).body.data, HIDDEN);
  const { items } = (await read(employee, '/customers')).body.data;
  const listed = items.find((c: { id: string }) => c.id === customerId);
  expect(only(listed, HIDDEN)).toEqual(one);
  return one;
}

const CONTRACTOR_FIELDS = ['customerPhone', 'customerEmail', 'customerAddress'];
async function contractorSees() {
  const job = (await read(contractor, `/jobs/${jobId}`)).body.data;
  const [listed] = (await read(contractor, '/jobs')).body.data.items;
  expect(listed).toEqual(job);
  expect(job.customerName).toBe('Jane Doe');
  expect(JSON.stringify(job)).not.toContain(PARTS.notes.notes);
  return only(job, CONTRACTOR_FIELDS);
}

describe('what employees see of a customer', () => {
  it('is only the name at first', async () => {
    expect(await employeeSees()).toEqual({});
  });

  it('follows each switch, on and off, at once', async () => {
    for (const [part, fields] of Object.entries(PARTS)) {
      expect((await change(owner, 'employee', { [part]: true })).status).toBe(200);
      expect(await employeeSees(), part).toEqual(fields);
      expect((await change(admin, 'employee', { [part]: false })).status).toBe(200);
      expect(await employeeSees(), part).toEqual({});
    }
  });

  it('is all that their search looks at', async () => {
    const found = async (s: Session, search: string) => (await read(s, `/customers?search=${search}`)).body.data.pagination.total;
    expect(await found(employee, 'jane')).toBe(1);
    for (const search of ['0101', 'example.test']) {
      expect(await found(employee, search), search).toBe(0);
      expect(await found(admin, search), search).toBe(1);
    }
    await change(owner, 'employee', { phone: true });
    expect(await found(employee, '0101')).toBe(1);
    expect(await found(employee, 'example.test')).toBe(0);
    await change(owner, 'employee', { notes: true });
    expect(await found(employee, 'gate')).toBe(0);
  });

  it('never limits owners and admins', async () => {
    for (const s of [owner, admin]) {
      expect((await read(s, `/customers/${customerId}`)).body.data).toMatchObject({
        ...PARTS.phone,
        ...PARTS.email,
        ...PARTS.address,
        ...PARTS.notes,
      });
    }
  });
});

describe('what contractors see of a customer', () => {
  it('starts with the phone and follows the switches', async () => {
    expect(await contractorSees()).toEqual({ customerPhone: '512-555-0101' });
    await change(admin, 'contractor', { phone: false, email: true });
    expect(await contractorSees()).toEqual({ customerEmail: 'jane@example.test' });
    await change(admin, 'contractor', { email: false, address: true });
    expect(await contractorSees()).toEqual({ customerAddress: '1 Oak St, Austin, TX 78704' });
    // Still no customer page.
    expect((await read(contractor, `/customers/${customerId}`)).status).toBe(403);
  });

  it('gives null for something switched on that is empty', async () => {
    const blank = { phone: null, email: null, addressLine1: null, city: null, state: null, postalCode: null };
    await request(app).patch(`/customers/${customerId}`).set(bearer(owner)).send(blank);
    await change(owner, 'contractor', { email: true, address: true });
    expect(await contractorSees()).toEqual({ customerPhone: null, customerEmail: null, customerAddress: null });
  });

  it('is never the notes', async () => {
    expect((await change(owner, 'contractor', { notes: true })).status).toBe(400);
    const sql = `INSERT INTO customer_access (company_id, role, phone, email, address, notes)
                 VALUES ($1, 'contractor', true, true, true, true)`;
    expect(await pgErrorCode(pool.query(sql, [owner.companyId]))).toBe('23514');
  });
});

describe('the switches', () => {
  it('are read and changed by owners and admins, one role at a time', async () => {
    const start = {
      employee: { phone: false, email: false, address: false, notes: false },
      contractor: { phone: true, email: false, address: false },
    };
    expect((await read(admin, '/customer-access')).body.data).toEqual(start);
    const changed = await change(admin, 'employee', { email: true });
    expect(changed.body.data).toEqual({ ...start, employee: { ...start.employee, email: true } });
    await change(owner, 'employee', { notes: true });
    expect((await read(owner, '/customer-access')).body.data.employee).toEqual({ ...start.employee, email: true, notes: true });
  });

  it('are closed to everyone else', async () => {
    const customer = await createUserAndLogin(owner.companyId, 'customer');
    for (const s of [employee, contractor, customer]) {
      expect((await read(s, '/customer-access')).status).toBe(403);
      expect((await change(s, 'employee', { phone: true })).status).toBe(403);
    }
    expect((await request(app).get('/customer-access')).status).toBe(401);
    expect(await employeeSees()).toEqual({});
  });

  it('refuse input that makes no sense', async () => {
    for (const body of [{}, { phone: 'yes' }, { phone: null }, { name: false }, { phone: true, companyId: owner.companyId }]) {
      expect((await change(owner, 'employee', body)).status, JSON.stringify(body)).toBe(400);
    }
    for (const role of ['owner', 'admin', 'customer']) expect((await change(owner, role, { phone: true })).status).toBe(400);
  });

  it("never touch or show another company's", async () => {
    const other = await registerCompany('access-other');
    await change(other, 'employee', { phone: true, email: true, address: true, notes: true });
    await change(other, 'contractor', { phone: false, email: true });
    expect(await employeeSees()).toEqual({});
    expect(await contractorSees()).toEqual({ customerPhone: '512-555-0101' });
    expect((await read(owner, '/customer-access')).body.data.employee.phone).toBe(false);
  });
});

describe('adding people', () => {
  it('is only for owners and admins', async () => {
    const body = { firstName: 'New', lastName: 'Person', email: 'new.person@example.test' };
    for (const path of ['/customers', '/contractors', '/employees']) {
      for (const s of [employee, contractor]) {
        const res = await request(app).post(path).set(bearer(s)).send({ ...body, password: 'long-enough-1' });
        expect(res.status, path).toBe(403);
      }
    }
  });
});
