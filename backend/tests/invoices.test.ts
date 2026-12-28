import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { lineCents, totalsOf } from '../src/modules/invoices/invoices.totals.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';
const ACTIONS = ['send', 'void'] as const;
type Step = (typeof ACTIONS)[number] | 'pay';
type Member = Session & { profileId: string | null };

let owner: Session;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;
let otherCustomerId: string;
let otherJobId: string;
let neighborId: string;
let jobId: string;

beforeAll(async () => {
  owner = await registerCompany('inv-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('inv-b');
  otherCustomerId = await insertRow('customers', { company_id: other.companyId, business_name: 'Foreign' });
  otherJobId = await insertRow('jobs', { company_id: other.companyId, customer_id: otherCustomerId, title: 'Foreign' });
  neighborId = await insertRow('customers', { company_id: owner.companyId, business_name: 'Neighbor' });
  jobId = await insertRow('jobs', { company_id: owner.companyId, customer_id: customer.profileId, title: 'Leak' });
});

const call = (s: Session, method: 'get' | 'post' | 'patch' | 'delete', path = '', body?: object) =>
  request(app)[method](`/invoices${path}`).set(bearer(s)).send(body);

const draft = (changes: Record<string, unknown> = {}) => ({
  customerId: customer.profileId,
  issuedOn: '2027-01-01',
  dueOn: '2027-01-31',
  items: [{ description: 'Labor', quantity: 2.5, unitPriceCents: 9999 }],
  ...changes,
});

const pay = (id: string, amountCents: number, s = owner) =>
  call(s, 'post', `/${id}/payments`, { amountCents, receivedOn: '2027-01-15', method: 'cash' });

async function make(changes: Record<string, unknown> = {}, ...actions: Step[]) {
  const res = await call(owner, 'post', '', draft(changes));
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  for (const action of actions) {
    const { id, totalCents } = res.body.data;
    const done = action === 'pay' ? await pay(id, totalCents) : await call(owner, 'post', `/${id}/${action}`);
    if (done.status >= 300) throw new Error(`${action} failed: ${JSON.stringify(done.body)}`);
  }
  return res.body.data;
}

const read = async (id: string) => (await call(owner, 'get', `/${id}`)).body.data;

describe('totals', () => {
  it('rounds each line, then the tax, without losing a cent', () => {
    expect(lineCents(2.5, 9999)).toBe(24998);
    expect(lineCents(1.15, 100)).toBe(115);
    expect(lineCents(0.01, 49)).toBe(0);
    expect(lineCents(0.01, 50)).toBe(1);
    expect(totalsOf([{ amountCents: 24998, taxable: true }, { amountCents: 2, taxable: true }], 8875)).toEqual({
      subtotalCents: 25000,
      discountCents: 0,
      taxCents: 2219,
      totalCents: 27219,
    });
  });
});

describe('discounts', () => {
  const lines = [
    { description: 'Parts', quantity: 1, unitPriceCents: 10_000 },
    { description: 'Labor', quantity: 1, unitPriceCents: 30_000, taxable: false },
  ];
  const patch = async (id: string, body: object) => (await call(owner, 'patch', `/${id}`, body)).body.data;

  it('come off before tax, evenly over taxed and untaxed lines', async () => {
    const percent = await make({ items: lines, taxMillipercent: 10_000, discountMillipercent: 10_000 });
    const amount = await make({ items: lines, taxMillipercent: 10_000, discountCents: 4000 });
    const totals = { subtotalCents: 40_000, discountCents: 4000, taxCents: 900, totalCents: 36_900 };
    expect(percent).toMatchObject({ ...totals, discountMillipercent: 10_000 });
    expect(amount).toMatchObject({ ...totals, discountMillipercent: null });
    expect(await make()).toMatchObject({ discountMillipercent: null, discountCents: 0 });
  });

  it('do not lose cents on very large amounts', () => {
    const items = [{ amountCents: 2_000_000_001, taxable: true }, { amountCents: 1, taxable: false }];
    expect(totalsOf(items, 100_000, { discountMillipercent: null, discountCents: 2_000_000_001 })).toEqual({
      subtotalCents: 2_000_000_002, discountCents: 2_000_000_001, taxCents: 1, totalCents: 2,
    });
    expect(totalsOf([], 8250, { discountMillipercent: 5000, discountCents: 0 }).totalCents).toBe(0);
  });

  it('follow the lines when a percentage, stay when an amount, and can be taken off', async () => {
    const { id } = await make({ items: lines, discountMillipercent: 10_000 });
    expect(await patch(id, { items: lines.slice(0, 1) })).toMatchObject({ discountCents: 1000, totalCents: 9000 });
    expect(await patch(id, { discountCents: 2500 })).toMatchObject({ discountMillipercent: null, totalCents: 7500 });
    expect(await patch(id, { items: lines })).toMatchObject({ discountCents: 2500, totalCents: 37_500 });
    expect(await patch(id, { message: 'Hi' })).toMatchObject({ discountCents: 2500 });
    expect(await patch(id, { discountCents: 0 })).toMatchObject({ discountCents: 0, totalCents: 40_000 });
  });

  it('are refused when they make no sense', async () => {
    const bad = [
      { discountCents: 40_001 }, { discountCents: -1 }, { discountCents: 1.5 }, { discountMillipercent: 0 },
      { discountMillipercent: 100_001 }, { discountMillipercent: 1000, discountCents: 1 },
      { discountCents: 30_000, depositCents: 10_001 },
      { items: [{ description: 'x', quantity: 2, unitPriceCents: 2_147_483_647 }], discountMillipercent: 90_000 },
    ];
    for (const changes of bad) {
      const res = await call(owner, 'post', '', draft({ items: lines, ...changes }));
      expect(res.status, JSON.stringify(changes)).toBe(400);
    }
    const { id } = await make({ items: lines, discountCents: 20_000 });
    expect((await call(owner, 'patch', `/${id}`, { items: lines.slice(0, 1) })).status).toBe(400);
  });

  it('never bring the total under what was paid, and a full one leaves nothing to pay', async () => {
    const { id } = await make({ items: lines }, 'send');
    await pay(id, 30_000);
    expect((await call(owner, 'patch', `/${id}`, { discountCents: 10_001 })).status).toBe(409);
    expect(await patch(id, { discountCents: 10_000 })).toMatchObject({ status: 'paid', totalCents: 30_000 });
    const free = await make({ items: lines, taxMillipercent: 8250, discountMillipercent: 100_000 }, 'send');
    expect(await read(free.id)).toMatchObject({ status: 'paid', taxCents: 0, totalCents: 0 });
  });
});

describe('creating', () => {
  it('makes a numbered draft and works out the totals itself', async () => {
    const first = await make({ jobId, taxMillipercent: 8250, message: ' Thank you ' });
    expect(first).toMatchObject({
      status: 'draft',
      customerName: 'Test customer',
      jobId,
      jobTitle: 'Leak',
      issuedOn: '2027-01-01',
      dueOn: '2027-01-31',
      message: 'Thank you',
      subtotalCents: 24998,
      taxCents: 2062,
      totalCents: 27060,
      sentAt: null,
      items: [{ description: 'Labor', quantity: 2.5, unitPriceCents: 9999, amountCents: 24998 }],
    });
    expect((await make()).number).toBe(first.number + 1);
  });

  it('gives each company its own numbers, and never the same one twice', async () => {
    const theirs = await call(other, 'post', '', draft({ customerId: otherCustomerId }));
    expect(theirs.body.data.number).toBe(1001);

    const together = await Promise.all([make(), make(), make()]);
    const numbers = together.map((i) => i.number as number);
    expect(new Set(numbers).size).toBe(3);

    const last = together.find((i) => i.number === Math.max(...numbers))!;
    expect((await call(owner, 'delete', `/${last.id}`)).status).toBe(200);
    expect((await make()).number).toBe(last.number + 1);
  });

  it('refuses bad input', async () => {
    const item = { description: 'x', quantity: 1, unitPriceCents: 1 };
    const bad: Record<string, unknown>[] = [
      { items: [] },
      { items: [{ ...item, quantity: 0 }] },
      { items: [{ ...item, quantity: 1.005 }] },
      { items: [{ ...item, unitPriceCents: -1 }] },
      { items: [{ ...item, description: ' ' }] },
      { items: [{ ...item, amountCents: 1 }] },
      { items: [{ ...item, quantity: 2, unitPriceCents: 2_147_483_647 }] },
      { dueOn: '2026-12-31' },
      { issuedOn: '2027-02-30' },
      { taxMillipercent: 100_001 },
      { totalCents: 1 },
      { status: 'paid' },
      { companyId: other.companyId },
      { company_id: other.companyId },
    ];
    for (const changes of bad) {
      const res = await call(owner, 'post', '', draft(changes));
      expect(res.status, JSON.stringify(changes)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it("refuses missing and foreign references alike, and another customer's job", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ customerId: MISSING }, 'customerId'],
      [{ customerId: otherCustomerId }, 'customerId'],
      [{ jobId: MISSING }, 'jobId'],
      [{ jobId: otherJobId }, 'jobId'],
      [{ customerId: neighborId, jobId }, 'jobId'],
    ];
    for (const [changes, field] of cases) {
      const res = await call(owner, 'post', '', draft(changes));
      expect(res.status).toBe(422);
      expect(res.body.error).toMatchObject({ code: 'INVALID_REFERENCE', details: { field } });
    }
  });
});

describe('editing', () => {
  it('replaces the lines and works out the totals again', async () => {
    const { id } = await make({ jobId });
    const res = await call(owner, 'patch', `/${id}`, {
      items: [
        { description: 'Part', quantity: 1, unitPriceCents: 1000 },
        { description: 'Labor', quantity: 2, unitPriceCents: 500 },
      ],
      taxMillipercent: 10_000,
      message: null,
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ subtotalCents: 2000, taxCents: 200, totalCents: 2200, jobId });
    expect(res.body.data.items.map((i: { description: string }) => i.description)).toEqual(['Part', 'Labor']);

    const taxOnly = await call(owner, 'patch', `/${id}`, { taxMillipercent: 0 });
    expect(taxOnly.body.data).toMatchObject({ totalCents: 2000 });
    expect(taxOnly.body.data.items).toHaveLength(2);
  });

  it('checks dates and references against what is stored', async () => {
    const { id } = await make({ jobId });
    expect((await call(owner, 'patch', `/${id}`, { dueOn: '2026-01-01' })).status).toBe(400);
    expect((await call(owner, 'patch', `/${id}`, { issuedOn: '2027-03-01' })).status).toBe(400);
    expect((await call(owner, 'patch', `/${id}`, {})).status).toBe(400);
    expect((await call(owner, 'patch', `/${id}`, { customerId: otherCustomerId, jobId: null })).status).toBe(422);
    expect((await call(owner, 'patch', `/${id}`, { jobId: otherJobId })).status).toBe(422);
    // The job stays behind with its own customer.
    expect((await call(owner, 'patch', `/${id}`, { customerId: neighborId })).status).toBe(422);
    const moved = await call(owner, 'patch', `/${id}`, { customerId: neighborId, jobId: null });
    expect(moved.body.data).toMatchObject({ customerName: 'Neighbor', jobId: null });
  });

  it('allows a sent invoice, except for its customer, but not a paid or void one', async () => {
    const { id } = await make({}, 'send');
    expect((await call(owner, 'patch', `/${id}`, { dueOn: '2027-02-15' })).body.data.dueOn).toBe('2027-02-15');
    expect((await call(owner, 'patch', `/${id}`, { customerId: neighborId })).status).toBe(409);
    for (const actions of [['send', 'pay'], ['send', 'void']] as const) {
      const locked = await make({}, ...actions);
      expect((await call(owner, 'patch', `/${locked.id}`, { message: 'x' })).status).toBe(409);
      expect((await read(locked.id)).message).toBeNull();
    }
  });
});

describe('sending, paying, voiding, and deleting', () => {
  it('taxes only the taxable lines, and keeps the choice when the rate changes', async () => {
    const line = { quantity: 1, unitPriceCents: 10_000 };
    const items = [
      { ...line, description: 'Part' },
      { ...line, description: 'Labor', taxable: false },
    ];
    const made = await call(owner, 'post', '', draft({ items, taxMillipercent: 8250 }));
    expect(made.body.data).toMatchObject({ subtotalCents: 20_000, taxCents: 825, totalCents: 20_825 });
    expect(made.body.data.items.map((i: { taxable: boolean }) => i.taxable)).toEqual([true, false]);
    const changed = await call(owner, 'patch', `/${made.body.data.id}`, { taxMillipercent: 10_000 });
    expect(changed.body.data).toMatchObject({ taxCents: 1000, totalCents: 21_000 });
    const bad = await call(owner, 'post', '', draft({ items: [{ ...items[0], taxable: 'no' }] }));
    expect(bad.status).toBe(400);
  });

  it('allows only the steps that make sense', async () => {
    const paths: { reach: Step[]; allowed: Record<string, string> }[] = [
      { reach: [], allowed: { send: 'sent' } },
      { reach: ['send'], allowed: { void: 'void' } },
      { reach: ['send', 'pay'], allowed: {} },
      { reach: ['send', 'void'], allowed: {} },
    ];
    for (const { reach, allowed } of paths) {
      for (const action of ACTIONS) {
        const { id } = await make({}, ...reach);
        const res = await call(owner, 'post', `/${id}/${action}`);
        const label = `${reach.join(' > ')} then ${action}`;
        expect(res.status, label).toBe(allowed[action] ? 200 : 409);
        if (allowed[action]) expect(res.body.data.status, label).toBe(allowed[action]);
      }
    }
  });

  it('is paid once its payments add up, and unpaid again when one is removed', async () => {
    const { id, totalCents } = await make({ depositCents: 5000 }, 'send');
    const part = await pay(id, 5000);
    expect(part.status).toBe(201);
    expect(part.body.data).toMatchObject({ status: 'sent', paidCents: 5000, depositCents: 5000, paidAt: null });
    expect(part.body.data.payments).toEqual([
      { id: expect.any(String), amountCents: 5000, receivedOn: '2027-01-15', method: 'cash', reference: null },
    ]);

    expect((await pay(id, totalCents - 5000 + 1)).status).toBe(400);
    const full = (await pay(id, totalCents - 5000)).body.data;
    expect(full).toMatchObject({ status: 'paid', paidCents: totalCents });
    expect(full.paidAt).toBeTruthy();
    expect((await pay(id, 1)).status).toBe(400);

    const undone = await call(owner, 'delete', `/${id}/payments/${full.payments[1].id}`);
    expect(undone.body.data).toMatchObject({ status: 'sent', paidCents: 5000, paidAt: null });
    expect((await call(owner, 'delete', `/${id}/payments/${full.payments[1].id}`)).status).toBe(404);
  });

  it('never takes more than is owed when two payments arrive at once', async () => {
    const { id, totalCents } = await make({}, 'send');
    const results = await Promise.all([pay(id, totalCents), pay(id, totalCents)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await read(id)).paidCents).toBe(totalCents);
  });

  it('keeps payments, total, and deposit consistent', async () => {
    const line = (unitPriceCents: number) => ({ items: [{ description: 'x', quantity: 1, unitPriceCents }] });
    const { id } = await make(line(10_000), 'send');
    await pay(id, 6000);
    expect((await call(owner, 'post', `/${id}/void`)).status).toBe(409);
    expect((await call(owner, 'patch', `/${id}`, line(5999))).status).toBe(409);
    expect((await call(owner, 'patch', `/${id}`, { depositCents: 10_001 })).status).toBe(400);
    expect((await call(owner, 'patch', `/${id}`, line(6000))).body.data.status).toBe('paid');

    expect((await call(owner, 'post', '', draft({ depositCents: 99_999_999 }))).status).toBe(400);
    expect((await make(line(0), 'send')).id).toBeTruthy();
    const nothing = await make(line(0), 'send');
    expect((await read(nothing.id)).status).toBe('paid');
  });

  it('refuses payments on drafts and void invoices, and bad ones', async () => {
    expect((await pay((await make()).id, 1)).status).toBe(409);
    expect((await pay((await make({}, 'send', 'void')).id, 1)).status).toBe(409);
    const { id } = await make({}, 'send');
    for (const body of [{ amountCents: 0 }, { amountCents: 1.5 }, { amountCents: 1, receivedOn: 'x' }, {}]) {
      expect((await call(owner, 'post', `/${id}/payments`, { receivedOn: '2027-01-15', method: 'cash', ...body })).status).toBe(400);
    }
  });

  it('records how it was paid, but never a card number', async () => {
    const { id } = await make({}, 'send');
    const record = (body: object) =>
      call(owner, 'post', `/${id}/payments`, { amountCents: 1, receivedOn: '2027-01-15', ...body });
    for (const method of ['cash', 'check', 'card', 'bank_transfer', 'other']) {
      expect((await record({ method })).status, method).toBe(201);
    }
    const res = await record({ method: 'check', reference: ' 1042 ' });
    expect(res.body.data.payments.at(-1)).toMatchObject({ method: 'check', reference: '1042' });
    for (const reference of ['4242424242424242', 'visa 4242 4242 4242 4242', '3782-822463-10005', 'x'.repeat(101)]) {
      expect((await record({ method: 'card', reference })).status, reference).toBe(400);
    }
    expect((await record({ method: 'bitcoin' })).status).toBe(400);
    expect((await record({})).status).toBe(400);
  });

  it('deletes drafts only', async () => {
    const { id } = await make();
    expect((await call(owner, 'delete', `/${id}`)).body.data).toEqual({ id, deleted: true });
    expect((await call(owner, 'get', `/${id}`)).status).toBe(404);
    for (const actions of [['send'], ['send', 'pay'], ['send', 'void']] as const) {
      const kept = await make({}, ...actions);
      expect((await call(owner, 'delete', `/${kept.id}`)).status).toBe(409);
      expect((await call(owner, 'get', `/${kept.id}`)).status).toBe(200);
    }
  });

  it('keeps the invoice when its job is deleted, and refuses to delete its customer', async () => {
    const customerId = await insertRow('customers', { company_id: owner.companyId, business_name: 'Billed' });
    const job = await insertRow('jobs', { company_id: owner.companyId, customer_id: customerId, title: 'Gone' });
    const { id } = await make({ customerId, jobId: job });
    expect((await request(app).delete(`/jobs/${job}`).set(bearer(owner))).status).toBe(200);
    expect(await read(id)).toMatchObject({ jobId: null, totalCents: 24998 });
    const res = await request(app).delete(`/customers/${customerId}`).set(bearer(owner));
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/invoices/);
  });
});

describe('listing', () => {
  it('filters by status, job, customer, number, and name', async () => {
    const customerId = await insertRow('customers', { company_id: owner.companyId, business_name: 'Filter 100% Person' });
    const job = await insertRow('jobs', { company_id: owner.companyId, customer_id: customerId, title: 'F' });
    const late = await make({ customerId, jobId: job, issuedOn: '2020-01-01', dueOn: '2020-01-02' }, 'send');
    const later = await make({ customerId, dueOn: '2999-01-01' }, 'send');
    const ids = async (query: string) =>
      (await call(owner, 'get', `?customerId=${customerId}&${query}`)).body.data.items.map((i: { id: string }) => i.id);
    expect(await ids('')).toEqual([later.id, late.id]);
    expect(await ids('status=sent')).toEqual([later.id, late.id]);
    expect(await ids('status=overdue&timeZone=America/Chicago')).toEqual([late.id]);
    expect(await ids('status=draft')).toEqual([]);
    expect(await ids(`jobId=${job}`)).toEqual([late.id]);
    expect(await ids(`search=%23${late.number}`)).toEqual([late.id]);
    expect(await ids('search=100%25')).toHaveLength(2);
    expect((await call(owner, 'get', '?status=junk')).status).toBe(400);
    expect((await call(owner, 'get', '?status=overdue&timeZone=Mars')).status).toBe(400);
  });
});

describe('who may do what', () => {
  it('keeps employees, contractors, and guests out', async () => {
    const { id } = await make({}, 'send');
    for (const who of [employee, contractor]) {
      expect((await call(who, 'get')).status).toBe(403);
      expect((await call(who, 'get', `/${id}`)).status).toBe(403);
      expect((await call(who, 'post', '', draft())).status).toBe(403);
      expect((await call(who, 'patch', `/${id}`, { message: 'x' })).status).toBe(403);
      for (const action of ACTIONS) expect((await call(who, 'post', `/${id}/${action}`)).status).toBe(403);
      expect((await pay(id, 1, who)).status).toBe(403);
      expect((await call(who, 'delete', `/${id}`)).status).toBe(403);
    }
    expect((await request(app).get('/invoices')).status).toBe(401);
  });

  it('shows a customer only their own invoices, and never a draft', async () => {
    const hidden = await make();
    const theirs = await make({}, 'send');
    const voided = await make({}, 'send', 'void');
    const neighbors = await make({ customerId: neighborId }, 'send');

    const res = await call(customer, 'get', '?pageSize=100');
    const items = res.body.data.items as { id: string; customerId: string; status: string }[];
    expect(items.map((i) => i.id)).toEqual(expect.arrayContaining([theirs.id, voided.id]));
    expect(items.every((i) => i.customerId === customer.profileId && i.status !== 'draft')).toBe(true);
    expect(res.body.data.pagination.total).toBe(items.length);
    expect((await call(customer, 'get', '?status=draft')).body.data.pagination.total).toBe(0);

    expect((await call(customer, 'get', `/${theirs.id}`)).body.data.items).toHaveLength(1);
    expect((await call(customer, 'get', `/${hidden.id}`)).status).toBe(404);
    expect((await call(customer, 'get', `/${neighbors.id}`)).status).toBe(404);

    expect((await call(customer, 'post', '', draft())).status).toBe(403);
    expect((await call(customer, 'patch', `/${theirs.id}`, { message: 'x' })).status).toBe(403);
    expect((await pay(theirs.id, 1, customer)).status).toBe(403);
    expect((await call(customer, 'delete', `/${theirs.id}`)).status).toBe(403);
  });

  it('does not show the title of a job that moved to another customer', async () => {
    const job = await insertRow('jobs', { company_id: owner.companyId, customer_id: customer.profileId, title: 'Moved' });
    const { id } = await make({ jobId: job }, 'send');
    await pool.query('UPDATE jobs SET customer_id = $1, title = $2 WHERE id = $3', [neighborId, 'PRIVATE', job]);
    const res = await call(customer, 'get', `/${id}`);
    expect(res.body.data).toMatchObject({ jobId: null, jobTitle: null });
    expect(res.text).not.toContain('PRIVATE');
  });
});

describe('another company', () => {
  it('cannot find, change, or delete an invoice', async () => {
    const { id } = await make();
    expect((await call(other, 'get', `/${id}`)).status).toBe(404);
    expect((await call(other, 'patch', `/${id}`, { message: 'x' })).status).toBe(404);
    for (const action of ACTIONS) expect((await call(other, 'post', `/${id}/${action}`)).status).toBe(404);
    expect((await call(other, 'delete', `/${id}`)).status).toBe(404);
    const paid = await make({}, 'send', 'pay');
    const { payments } = await read(paid.id);
    expect((await pay(paid.id, 1, other)).status).toBe(404);
    expect((await call(other, 'delete', `/${paid.id}/payments/${payments[0].id}`)).status).toBe(404);
    // Nor through an invoice of the right company but the wrong number.
    expect((await call(owner, 'delete', `/${id}/payments/${payments[0].id}`)).status).toBe(404);
    expect((await read(paid.id)).status).toBe('paid');
    expect(await read(id)).toMatchObject({ status: 'draft', message: null });
    const list = await call(other, 'get', `?customerId=${customer.profileId}`);
    expect(list.body.data.pagination.total).toBe(0);
    expect((await call(owner, 'get', '/not-an-id')).status).toBe(400);
  });

  it('is kept apart by the database too', async () => {
    const values = { number: 9001, issued_on: '2027-01-01', due_on: '2027-01-01', subtotal_cents: 0, tax_cents: 0, total_cents: 0 };
    const mine = { ...values, company_id: owner.companyId, customer_id: customer.profileId };
    expect(await pgErrorCode(insertRow('invoices', { ...mine, customer_id: otherCustomerId }))).toBe('23503');
    expect(await pgErrorCode(insertRow('invoices', { ...mine, job_id: otherJobId }))).toBe('23503');
    const { id } = await make();
    const payment = { invoice_id: id, company_id: other.companyId, amount_cents: 1, received_on: '2027-01-01' };
    expect(await pgErrorCode(insertRow('invoice_payments', payment))).toBe('23503');
    const item = { invoice_id: id, position: 9, description: 'x', quantity: 1, unit_price_cents: 1, amount_cents: 1 };
    expect(await pgErrorCode(insertRow('invoice_items', { ...item, company_id: other.companyId }))).toBe('23503');
  });
});
