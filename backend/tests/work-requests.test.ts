import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { pool } from '../src/db/pool.ts';
import { settleBackground } from '../src/lib/background.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import {
  MAX_FROM_LINK_PER_DAY,
  MAX_NOTICES_PER_DAY,
  MAX_PER_CUSTOMER_PER_DAY,
} from '../src/modules/work-requests/work-requests.service.ts';
import { bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

const app = createApp({ workRequestLimit: 10_000 });

type Person = Session & { profileId: string | null };
let owner: Session;
let admin: Person;
let employee: Person;
let contractor: Person;
let customer: Person;
let other: Session;
let otherCustomerId: string;

const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, who: Session, body?: object) =>
  request(app)[method](path).set(bearer(who)).send(body);
const send = (path: string, body: object) => request(app).post(`/public${path}`).send(body);

const typed = {
  firstName: 'Rosa',
  lastName: 'Delgado',
  phone: '(503) 555-0142',
  addressLine1: '12 Elm St',
  description: 'The kitchen sink leaks',
};
const quoteBody = (customerId: string | null) => ({
  customerId,
  title: 'Fix sink',
  issuedOn: '2027-01-01',
  expiresOn: '2027-02-01',
  items: [{ description: 'Labor', quantity: 1, unitPriceCents: 100 }],
});

const codeOf = (url: string) => url.split('/').pop()!;
const turnOn = async (who: Session) => codeOf((await call('patch', '/work-requests/link', who, { isOn: true })).body.data.url);

/** A request in the database, as if it came through the link. */
const make = (companyId = owner.companyId, more: Record<string, unknown> = {}) =>
  insertRow('work_requests', { company_id: companyId, first_name: 'Rosa', last_name: 'Delgado', description: 'Leak', ...more });
const rowOf = async (id: string) => (await pool.query('SELECT * FROM work_requests WHERE id = $1', [id])).rows[0];
const count = async (table: 'jobs' | 'quotes' | 'customers' | 'work_requests', companyId = owner.companyId) =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE company_id = $1`, [companyId])).rows[0].n;

beforeAll(async () => {
  [owner, other] = [await registerCompany('requests'), await registerCompany('others')];
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  otherCustomerId = await insertRow('customers', { company_id: other.companyId, first_name: 'Not', last_name: 'Yours' });
});

beforeEach(async () => {
  await settleBackground();
  await pool.query('DELETE FROM work_requests');
  sentEmails.length = 0;
});
afterEach(() => vi.restoreAllMocks());

describe('the link', () => {
  it('starts off, and is changed by owners only', async () => {
    expect((await call('get', '/work-requests/link', owner)).body.data).toEqual({ isOn: false, url: null });
    for (const who of [admin, employee, contractor, customer]) {
      expect((await call('patch', '/work-requests/link', who, { isOn: true })).status).toBe(403);
    }
    for (const who of [employee, contractor, customer]) {
      expect((await call('get', '/work-requests/link', who)).status).toBe(403);
    }
    const on = (await call('patch', '/work-requests/link', owner, { isOn: true })).body.data;
    expect(on).toEqual({ isOn: true, url: expect.stringMatching(/^http.+\/request\/[\w-]{16}$/) });
    expect((await call('get', '/work-requests/link', admin)).body.data).toEqual(on);
    expect((await call('get', '/work-requests/link', other)).body.data).toEqual({ isOn: false, url: null });
  });

  it('refuses an empty change and unknown fields', async () => {
    for (const body of [{}, { replace: false }, { isOn: true, companyId: other.companyId }, { code: 'mine' }]) {
      expect((await call('patch', '/work-requests/link', owner, body)).status).toBe(400);
    }
  });

  it('shows the company, and works only while it is on and not replaced', async () => {
    const code = await turnOn(owner);
    const form = await send('/request/form', { code });
    expect(form.body.data).toEqual({ name: 'requests Services', phone: null, logo: null });

    await call('patch', '/work-requests/link', owner, { isOn: false });
    const off = [await send('/request/form', { code }), await send('/request', { code, ...typed })];
    const next = codeOf((await call('patch', '/work-requests/link', owner, { isOn: true, replace: true })).body.data.url);
    expect(next).not.toBe(code);
    const replaced = [await send('/request/form', { code }), await send('/request', { code, ...typed })];
    const unknown = [await send('/request/form', { code: 'nope' }), await send('/request', { code: 'nope', ...typed })];
    for (const res of [...off, ...replaced, ...unknown]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(unknown[0]!.body);
    }
    expect((await send('/request/form', { code: next })).status).toBe(200);
    expect(await count('work_requests')).toBe(0);
  });
});

describe('asking through the link', () => {
  let code: string;
  beforeAll(async () => {
    code = await turnOn(owner);
  });

  it('saves what was typed in the right company, and says only that it arrived', async () => {
    const res = await send('/request', { code, ...typed, email: ' Rosa@Example.test ', preferredTime: 'Mornings', city: 'Salem' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ sent: true });
    const { items } = (await call('get', '/work-requests', owner)).body.data;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: 'Rosa Delgado', email: 'rosa@example.test', phone: typed.phone, addressLine1: '12 Elm St', city: 'Salem',
      description: typed.description, preferredTime: 'Mornings', status: 'new', customerId: null, fromCustomer: false,
    });
    expect((await call('get', '/work-requests', other)).body.data.items).toEqual([]);
  });

  it.each([
    ['no way to reach them', { phone: '' }, 'phone'],
    ['no last name', { lastName: '' }, 'lastName'],
    ['no description', { description: '  ' }, 'description'],
    ['a description that is too long', { description: 'x'.repeat(2001) }, 'description'],
    ['no address', { addressLine1: '' }, 'addressLine1'],
    ['a bad email', { email: 'nope' }, 'email'],
  ])('refuses %s', async (_, change, path) => {
    const res = await send('/request', { code, ...typed, ...change });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
    expect(await count('work_requests')).toBe(0);
  });

  it('refuses fields that are not the sender\'s to set', async () => {
    for (const extra of [{ companyId: other.companyId }, { company_id: other.companyId }, { status: 'accepted' }, { customerId: customer.profileId }]) {
      expect((await send('/request', { code, ...typed, ...extra })).status).toBe(400);
    }
  });

  it('takes a business without a person, and an email without a phone', async () => {
    const { firstName: _, lastName: _l, phone: _p, ...rest } = typed;
    expect((await send('/request', { code, ...rest, businessName: 'Elm Cafe', email: 'cafe@example.test' })).status).toBe(201);
  });

  it('drops what fills in the hidden field, without saying so', async () => {
    const res = await send('/request', { code, ...typed, website: 'http://spam.test' });
    expect([res.status, res.body.data]).toEqual([201, { sent: true }]);
    await settleBackground();
    expect(await count('work_requests')).toBe(0);
    expect(sentEmails).toEqual([]);
  });

  it('limits one address, counting only requests that were sent', async () => {
    const limited = createApp({ workRequestLimit: 2 });
    const post = (body: object) => request(limited).post('/public/request').send(body);
    for (let i = 0; i < 3; i++) expect((await post({ code, ...typed, phone: '' })).status).toBe(400);
    expect((await post({ code, ...typed })).status).toBe(201);
    expect((await post({ code, ...typed })).status).toBe(201);
    const res = await post({ code, ...typed });
    expect([res.status, res.body.error.code]).toEqual([429, 'RATE_LIMITED']);
  });

  it('limits the company for a day, without stopping its customers', async () => {
    await pool.query(
      `INSERT INTO work_requests (company_id, first_name, description) SELECT $1, 'A', 'B' FROM generate_series(1, $2)`,
      [owner.companyId, MAX_FROM_LINK_PER_DAY],
    );
    expect((await send('/request', { code, ...typed })).status).toBe(429);
    expect((await call('post', '/work-requests', customer, { description: 'Help' })).status).toBe(201);
    await pool.query(`UPDATE work_requests SET created_at = now() - interval '25 hours'`);
    expect((await send('/request', { code, ...typed })).status).toBe(201);
  });
});

describe('the emails', () => {
  let code: string;
  beforeAll(async () => {
    code = await turnOn(owner);
  });
  const recipients = () => sentEmails.map(({ to }) => to).sort();

  it('go to the owner, and to admins only when turned on, with nothing that was typed', async () => {
    await send('/request', { code, ...typed });
    await settleBackground();
    expect(recipients()).toEqual([owner.email]);
    const [{ id }] = (await call('get', '/work-requests', owner)).body.data.items;
    const text = JSON.stringify(sentEmails[0]);
    expect(text).toContain(`/requests/${id}`);
    expect(text).not.toMatch(/Rosa|Delgado|555|Elm|sink/);

    sentEmails.length = 0;
    await call('patch', '/auth/company', owner, { emailAdminsOnQuoteAnswer: true });
    await call('post', '/work-requests', customer, { description: 'Help' });
    await settleBackground();
    expect(recipients()).toEqual([admin.email, owner.email].sort());
    await call('patch', '/auth/company', owner, { emailAdminsOnQuoteAnswer: false });
  });

  it('stop at the daily limit, and a failed one does not lose the request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    expect((await send('/request', { code, ...typed })).status).toBe(201);
    await settleBackground();
    expect(await count('work_requests')).toBe(1);

    await pool.query(
      `INSERT INTO work_requests (company_id, first_name, description, notified_at)
       SELECT $1, 'A', 'B', now() FROM generate_series(2, $2)`,
      [owner.companyId, MAX_NOTICES_PER_DAY],
    );
    sentEmails.length = 0;
    expect((await send('/request', { code, ...typed })).status).toBe(201);
    await settleBackground();
    expect(sentEmails).toEqual([]);
  });
});

describe('customers with a login', () => {
  it('ask without contact details, and see only their own, without internal fields', async () => {
    const res = await call('post', '/work-requests', customer, { description: ' New faucet ', preferredTime: 'Friday' });
    expect(res.status).toBe(201);
    const mine = { id: expect.any(String), description: 'New faucet', preferredTime: 'Friday', placeLabel: null, status: 'new', createdAt: expect.any(String) };
    expect(res.body.data).toEqual(mine);
    const foreign = await make();
    const { items, pagination } = (await call('get', '/work-requests', customer)).body.data;
    expect(items).toEqual([mine]);
    expect(pagination.total).toBe(1);
    expect((await call('get', `/work-requests/${res.body.data.id}`, customer)).body.data).toEqual(mine);
    expect((await call('get', `/work-requests/${foreign}`, customer)).status).toBe(404);
    expect((await call('get', `/work-requests/${res.body.data.id}`, owner)).body.data).toMatchObject({
      customerId: customer.profileId, fromCustomer: true, email: customer.email, name: 'Test customer', matches: [],
    });
  });

  it('cannot set anything else, and have a daily limit', async () => {
    for (const extra of [{ customerId: otherCustomerId }, { companyId: other.companyId }, { firstName: 'X' }, { status: 'accepted' }]) {
      expect((await call('post', '/work-requests', customer, { description: 'Help', ...extra })).status).toBe(400);
    }
    await pool.query(
      `INSERT INTO work_requests (company_id, customer_id, from_customer, first_name, description)
       SELECT $1, $2, true, 'A', 'B' FROM generate_series(1, $3)`,
      [owner.companyId, customer.profileId, MAX_PER_CUSTOMER_PER_DAY],
    );
    expect((await call('post', '/work-requests', customer, { description: 'Help' })).status).toBe(429);
  });
});

describe('who may do what', () => {
  it('keeps employees and contractors out, and customers from managing', async () => {
    const id = await make(owner.companyId, { customer_id: customer.profileId });
    for (const who of [employee, contractor]) {
      expect((await call('get', '/work-requests', who)).status).toBe(403);
      expect((await call('get', `/work-requests/${id}`, who)).status).toBe(403);
    }
    for (const who of [owner, admin, employee, contractor]) {
      expect((await call('post', '/work-requests', who, { description: 'Help' })).status).toBe(403);
    }
    for (const who of [employee, contractor, customer]) {
      expect((await call('patch', `/work-requests/${id}`, who, { status: 'declined' })).status).toBe(403);
      expect((await call('post', `/work-requests/${id}/customer`, who, { create: true })).status).toBe(403);
      expect((await call('delete', `/work-requests/${id}`, who)).status).toBe(403);
    }
    expect((await call('post', '/jobs', employee, { customerId: customer.profileId, title: 'Sink', workRequestId: id })).status).toBe(403);
    expect((await request(app).get('/work-requests')).status).toBe(401);
    expect((await rowOf(id)).status).toBe('new');
  });

  it('never reaches another company', async () => {
    const id = await make(other.companyId);
    const missing = '00000000-0000-4000-8000-000000000000';
    for (const target of [id, missing]) {
      expect((await call('get', `/work-requests/${target}`, owner)).status).toBe(404);
      expect((await call('patch', `/work-requests/${target}`, owner, { status: 'declined' })).status).toBe(404);
      expect((await call('post', `/work-requests/${target}/customer`, owner, { create: true })).status).toBe(404);
      expect((await call('delete', `/work-requests/${target}`, owner)).status).toBe(404);
      for (const [path, body] of [['/jobs', { customerId: customer.profileId, title: 'Sink' }], ['/quotes', quoteBody(customer.profileId)]] as const) {
        const res = await call('post', path, owner, { ...body, workRequestId: target });
        expect([res.status, res.body.error.details]).toEqual([422, { field: 'workRequestId' }]);
      }
    }
    expect(await rowOf(id)).toMatchObject({ status: 'new', customer_id: null });

    const mine = await make();
    expect((await call('post', `/work-requests/${mine}/customer`, owner, { customerId: otherCustomerId })).status).toBe(422);
    expect(await pgErrorCode(make(owner.companyId, { customer_id: otherCustomerId }))).toBe('23503');
  });
});

describe('handling a request', () => {
  it('filters by status and declines, which can be undone', async () => {
    const id = await make();
    await make();
    const declined = await call('patch', `/work-requests/${id}`, admin, { status: 'declined' });
    expect(declined.body.data.status).toBe('declined');
    const ids = async (status: string) =>
      (await call('get', `/work-requests?status=${status}`, owner)).body.data.items.map((r: { id: string }) => r.id);
    expect(await ids('declined')).toEqual([id]);
    expect(await ids('new')).toHaveLength(1);
    expect((await call('post', '/quotes', owner, { ...quoteBody(customer.profileId), workRequestId: id })).status).toBe(409);
    expect((await call('patch', `/work-requests/${id}`, owner, { status: 'new' })).body.data.status).toBe('new');
    expect((await call('patch', `/work-requests/${id}`, owner, { status: 'accepted' })).status).toBe(400);
    expect((await call('delete', `/work-requests/${id}`, owner)).body.data).toEqual({ id, deleted: true });
  });

  it('suggests customers with the same email or phone, from this company only', async () => {
    const found = (more: object) => insertRow('customers', { company_id: owner.companyId, first_name: 'M', last_name: 'M', ...more });
    const byPhone = await found({ phone: '+1 503.555.7001' });
    const byEmail = await found({ email: 'match@example.test' });
    await found({ phone: '555' });
    await insertRow('customers', { company_id: other.companyId, first_name: 'M', phone: '5035557001' });
    const matches = async (more: Record<string, unknown>) =>
      (await call('get', `/work-requests/${await make(owner.companyId, more)}`, owner)).body.data.matches.map((m: { id: string }) => m.id);
    expect(await matches({ phone: '(503) 555-7001', email: 'match@example.test' })).toEqual([byPhone, byEmail]);
    expect(await matches({ phone: '555' })).toEqual([]);
    expect(await matches({})).toEqual([]);
  });

  it('adds the person as a customer once, with what they typed', async () => {
    const id = await make(owner.companyId, { phone: '503-555-0142', address_line1: '12 Elm St', city: 'Salem' });
    const before = await count('customers');
    const both = await Promise.all([1, 2].map(() => call('post', `/work-requests/${id}/customer`, owner, { create: true })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await count('customers')).toBe(before + 1);
    const { customerId } = both.find((r) => r.status === 200)!.body.data;
    expect((await call('get', `/customers/${customerId}`, owner)).body.data).toMatchObject({
      name: 'Rosa Delgado', phone: '503-555-0142', addressLine1: '12 Elm St', city: 'Salem', userId: null,
    });
    // Still open to correction while it is new.
    const changed = await call('post', `/work-requests/${id}/customer`, owner, { customerId: customer.profileId });
    expect(changed.body.data).toMatchObject({ customerId: customer.profileId, customerName: 'Test customer' });
  });

  it('keeps a request from a login with its customer', async () => {
    const { id } = (await call('post', '/work-requests', customer, { description: 'Help' })).body.data;
    const someone = await insertRow('customers', { company_id: owner.companyId, first_name: 'Some', last_name: 'One' });
    expect((await call('post', `/work-requests/${id}/customer`, owner, { customerId: someone })).status).toBe(409);
    await call('post', '/jobs', owner, { customerId: someone, title: 'Sink', workRequestId: id });
    expect(await rowOf(id)).toMatchObject({ status: 'accepted', customer_id: customer.profileId });
  });
});

describe('turning a request into work', () => {
  it.each(['/jobs', '/quotes'])('links what %s creates, only once even when two people try', async (path) => {
    const id = await make();
    const body = path === '/jobs' ? { customerId: customer.profileId, title: 'Sink' } : quoteBody(customer.profileId);
    const table = path === '/jobs' ? 'jobs' : 'quotes';
    const before = await count(table);
    const results = await Promise.all([owner, admin].map((who) => call('post', path, who, { ...body, workRequestId: id })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await count(table)).toBe(before + 1);
    const made = results.find((r) => r.status === 201)!.body.data.id;
    const after = (await call('get', `/work-requests/${id}`, owner)).body.data;
    expect(after).toMatchObject({ status: 'accepted', customerId: customer.profileId, [path === '/jobs' ? 'jobId' : 'quoteId']: made });
    for (const status of ['new', 'declined']) {
      expect((await call('patch', `/work-requests/${id}`, owner, { status })).status).toBe(409);
    }

    // Deleting what it became lets it be answered again.
    expect((await call('delete', `${path}/${made}`, owner)).status).toBe(200);
    expect((await call('patch', `/work-requests/${id}`, owner, { status: 'new' })).status).toBe(200);
  });

  it('leaves the request alone when saving fails', async () => {
    const id = await make();
    expect((await call('post', '/jobs', owner, { customerId: otherCustomerId, title: 'Sink', workRequestId: id })).status).toBe(422);
    expect((await call('post', '/quotes', owner, { ...quoteBody(otherCustomerId), workRequestId: id })).status).toBe(422);
    expect(await rowOf(id)).toMatchObject({ status: 'new', job_id: null, quote_id: null, customer_id: null });
  });

  it('survives its customer being deleted', async () => {
    const gone = await insertRow('customers', { company_id: owner.companyId, first_name: 'Gone', last_name: 'Soon' });
    const id = await make(owner.companyId, { customer_id: gone });
    expect((await call('delete', `/customers/${gone}`, owner)).status).toBe(200);
    expect(await rowOf(id)).toMatchObject({ customer_id: null, first_name: 'Rosa' });
  });
});

describe('the dashboard', () => {
  it('counts new requests for owners and admins only', async () => {
    await make();
    await make(owner.companyId, { status: 'declined' });
    await make(other.companyId);
    expect((await call('get', '/dashboard', owner)).body.data.newRequests).toBe(1);
    expect((await call('get', '/dashboard', admin)).body.data.newRequests).toBe(1);
    expect((await call('get', '/dashboard', employee)).body.data).not.toHaveProperty('newRequests');
  });
});
