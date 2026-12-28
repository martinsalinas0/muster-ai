import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

let owner: Session;
let other: Session;

const get = (s: Session, query: Record<string, string> = {}) =>
  request(app).get('/reports/profit').query({ from: '2026-01-01', to: '2026-03-31', timeZone: 'America/Chicago', ...query }).set(bearer(s));

async function job(company_id: string, customer_id: string, title: string, amount_cents: number | null, completed_at: string, costs: number[] = [], status = 'completed') {
  const job_id = await insertRow('jobs', { company_id, customer_id, title, amount_cents, status, completed_at: status === 'completed' ? completed_at : null });
  for (const amount of costs) await insertRow('job_costs', { company_id, job_id, kind: 'part', amount_cents: amount, updated_by_name: 'x' });
}

beforeAll(async () => {
  owner = await registerCompany('rep-a');
  other = await registerCompany('rep-b');
  const ann = await insertRow('customers', { company_id: owner.companyId, first_name: 'Ann', last_name: 'Good' });
  const bob = await insertRow('customers', { company_id: owner.companyId, first_name: 'Bob', last_name: 'Bad' });
  const add = (customer: string, ...rest: [string, number | null, string, number[]?, string?]) => job(owner.companyId, customer, ...rest);
  await add(ann, 'Big', 100_000, '2026-01-15T12:00:00Z', [20_000, 10_000]);
  await add(ann, 'No costs', 5_000, '2026-01-20T12:00:00Z');
  await add(bob, 'Lost', 10_000, '2026-03-10T12:00:00Z', [25_000]);
  // Still March 31 in Chicago, and already April there.
  await add(bob, 'Last evening', 1_000, '2026-04-01T04:59:00Z', [400]);
  await add(bob, 'Too late', 1_000, '2026-04-01T05:00:00Z');
  await add(ann, 'Too early', 1_000, '2026-01-01T05:59:00Z');
  await add(ann, 'No price', null, '2026-02-02T12:00:00Z', [700]);
  await add(ann, 'Not done', 9_000, '', [1], 'scheduled');
  const theirs = await insertRow('customers', { company_id: other.companyId, business_name: 'Theirs' });
  await job(other.companyId, theirs, 'Theirs', 7_000_000, '2026-01-15T12:00:00Z');
});

describe('GET /reports/profit', () => {
  it('adds up completed jobs with a price, by month, job, and customer', async () => {
    const res = await get(owner);
    expect(res.status, res.text).toBe(200);
    const { totals, months, jobs, customers } = res.body.data;
    expect(totals).toEqual({ jobs: 4, priceCents: 116_000, costCents: 55_400, profitCents: 60_600, withoutPrice: 1, withoutCosts: 1 });
    expect(months).toEqual([
      { month: '2026-01', jobs: 2, priceCents: 105_000, costCents: 30_000, profitCents: 75_000 },
      { month: '2026-02', jobs: 0, priceCents: 0, costCents: 0, profitCents: 0 },
      { month: '2026-03', jobs: 2, priceCents: 11_000, costCents: 25_400, profitCents: -14_400 },
    ]);
    expect(jobs.best.map((j: { title: string }) => j.title)).toEqual(['Big', 'No costs', 'Last evening']);
    expect(jobs.worst).toEqual([
      { id: expect.any(String), title: 'Lost', customerName: 'Bob Bad', priceCents: 10_000, costCents: 25_000, profitCents: -15_000 },
    ]);
    expect(customers.best).toEqual([{ id: expect.any(String), name: 'Ann Good', jobs: 2, priceCents: 105_000, costCents: 30_000, profitCents: 75_000 }]);
    expect(customers.worst).toMatchObject([{ name: 'Bob Bad', profitCents: -14_400 }]);
  });

  it('starts at zero, and starts in the middle of a month', async () => {
    const { totals, months } = (await get(owner, { from: '2025-01-15', to: '2025-02-01' })).body.data;
    expect(totals).toEqual({ jobs: 0, priceCents: 0, costCents: 0, profitCents: 0, withoutPrice: 0, withoutCosts: 0 });
    expect(months.map((m: { month: string }) => m.month)).toEqual(['2025-01', '2025-02']);
    expect((await get(owner, { from: '2026-01-16', to: '2026-01-31' })).body.data.totals.jobs).toBe(1);
  });

  it('is only for owners and admins, and only about their company', async () => {
    const admin = await createUserAndLogin(owner.companyId, 'admin');
    expect((await get(admin)).status).toBe(200);
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      expect((await get(await createUserAndLogin(owner.companyId, role))).status).toBe(403);
    }
    expect((await request(app).get('/reports/profit')).status).toBe(401);
    const theirs = (await get(other)).body.data;
    expect(theirs.totals.priceCents).toBe(7_000_000);
    expect(JSON.stringify(theirs)).not.toContain('Ann');
  });

  it('refuses dates that make no sense', async () => {
    const bad: Record<string, string>[] = [{ from: '2026-04-01' }, { from: '2020-01-01' }, { to: 'x' }, { timeZone: 'nowhere' }, { company_id: 'x' }];
    for (const query of bad) expect((await get(owner, query)).status).toBe(400);
  });
});

describe('the other reports', () => {
  let boss: Session;
  let rival: Session;
  let ann: string;
  const RANGE = { from: '2026-01-01', to: '2026-03-31' };
  const read = (s: Session, name: string, query: Record<string, string>) => request(app).get(`/reports/${name}`).query(query).set(bearer(s));
  /** Days from today in UTC, as a date. */
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  let number = 5000;
  async function invoice(company_id: string, customer_id: string, status: string, issued_on: string, due_on: string, total: number, paid: [number, string, string | null][] = []) {
    const sum = paid.reduce((n, [cents]) => n + cents, 0);
    const invoice_id = await insertRow('invoices', {
      company_id, customer_id, number: ++number, status, issued_on, due_on, subtotal_cents: total - 100, tax_cents: 100, total_cents: total, paid_cents: sum,
      paid_at: status === 'paid' ? '2026-02-01' : null, voided_at: status === 'void' ? '2026-02-01' : null,
    });
    for (const [amount_cents, received_on, method] of paid) await insertRow('invoice_payments', { company_id, invoice_id, amount_cents, received_on, method });
  }

  beforeAll(async () => {
    boss = await registerCompany('rep-c');
    rival = await registerCompany('rep-d');
    ann = await insertRow('customers', { company_id: boss.companyId, first_name: 'Ann' });
    const bob = await insertRow('customers', { company_id: boss.companyId, first_name: 'Bob' });
    const theirs = await insertRow('customers', { company_id: rival.companyId, first_name: 'Theirs' });
    const bill = (who: string, ...rest: [string, string, string, number, [number, string, string | null][]?]) => invoice(boss.companyId, who, ...rest);
    await bill(ann, 'paid', '2026-01-01', '2026-01-31', 10_000, [[4000, '2026-01-31', 'check'], [6000, '2026-03-31', 'cash']]);
    await bill(ann, 'sent', '2026-03-31', day(-1), 5000, [[1000, '2026-04-01', 'check']]);
    await bill(ann, 'sent', '2026-04-01', day(0), 700);
    await bill(bob, 'sent', '2025-12-31', day(-31), 9000, [[500, '2026-01-05', null]]);
    await bill(bob, 'sent', '2025-06-01', day(-91), 1000);
    await bill(bob, 'void', '2026-02-01', '2026-02-02', 8000);
    await bill(bob, 'draft', '2026-02-01', '2026-02-02', 8000);
    await invoice(rival.companyId, theirs, 'sent', '2026-02-01', '2026-02-02', 7_000_000);

    const add = async (company_id: string, customer_id: string, status: string, created_at: string, more: Record<string, unknown> = {}) =>
      insertRow('jobs', { company_id, customer_id, title: 'x', status, created_at, ...more });
    await add(boss.companyId, ann, 'completed', '2026-01-10T12:00:00Z', { completed_at: '2026-01-12T12:00:00Z' });
    // Still March in Chicago.
    await add(boss.companyId, ann, 'completed', '2026-03-28T05:00:00Z', { completed_at: '2026-04-01T04:59:00Z' });
    await add(boss.companyId, ann, 'completed', '2026-02-20T12:00:00Z', { completed_at: '2026-02-01T12:00:00Z' });
    await add(boss.companyId, ann, 'cancelled', '2025-12-01T12:00:00Z', { updated_at: '2026-02-03T12:00:00Z' });
    const job_id = await add(boss.companyId, ann, 'cancelled', '2025-12-01T12:00:00Z', { updated_at: '2026-03-03T12:00:00Z' });
    await insertRow('job_changes', { company_id: boss.companyId, job_id, action: 'changed', created_at: '2026-01-03T12:00:00Z', changes: JSON.stringify([{ field: 'status', from: 'new', to: 'cancelled' }]) });
    await add(rival.companyId, theirs, 'new', '2026-01-10T12:00:00Z');
  });

  it('add up what was billed and what came in, each by its own day', async () => {
    const res = await read(boss, 'money', RANGE);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data).toEqual({
      totals: { invoices: 2, billedCents: 15_000, taxCents: 200, payments: 3, receivedCents: 10_500 },
      months: [
        { month: '2026-01', billedCents: 10_000, receivedCents: 4500 },
        { month: '2026-02', billedCents: 0, receivedCents: 0 },
        { month: '2026-03', billedCents: 5000, receivedCents: 6000 },
      ],
      methods: [
        { method: 'cash', payments: 1, receivedCents: 6000 },
        { method: 'check', payments: 1, receivedCents: 4000 },
        { method: null, payments: 1, receivedCents: 500 },
      ],
    });
  });

  it('say who owes money and how late it is', async () => {
    const { totals, ages, customers } = (await read(boss, 'owed', { timeZone: 'UTC' })).body.data;
    expect(totals).toEqual({ customers: 2, invoices: 4, owedCents: 14_200, lateInvoices: 3, lateCents: 13_500 });
    expect(ages).toEqual([
      { age: 'not_due', invoices: 1, owedCents: 700 },
      { age: '1_30', invoices: 1, owedCents: 4000 },
      { age: '31_60', invoices: 1, owedCents: 8500 },
      { age: '61_90', invoices: 0, owedCents: 0 },
      { age: 'over_90', invoices: 1, owedCents: 1000 },
    ]);
    expect(customers).toMatchObject([
      { name: 'Bob', owedCents: 9500, lateCents: 9500, invoices: [{ daysLate: 91, owedCents: 1000 }, { daysLate: 31, dueOn: day(-31) }] },
      { id: ann, name: 'Ann', owedCents: 4700, lateCents: 4000, invoices: [{ daysLate: 1 }, { daysLate: 0 }] },
    ]);
  });

  it('count jobs added, completed, and cancelled, and how long they took', async () => {
    const res = await read(boss, 'jobs', { ...RANGE, timeZone: 'America/Chicago' });
    expect(res.status, res.text).toBe(200);
    const { totals, months } = res.body.data;
    expect(totals).toMatchObject({ added: 3, completed: 3, cancelled: 2 });
    expect(totals.averageDays).toBeCloseTo(3, 2);
    expect(months).toEqual([
      { month: '2026-01', added: 1, completed: 1, cancelled: 1 },
      { month: '2026-02', added: 1, completed: 1, cancelled: 1 },
      { month: '2026-03', added: 1, completed: 1, cancelled: 0 },
    ]);
  });

  it('start at zero', async () => {
    const empty = await registerCompany('rep-e');
    expect((await read(empty, 'money', RANGE)).body.data).toMatchObject({ totals: { billedCents: 0, receivedCents: 0 }, methods: [] });
    expect((await read(empty, 'owed', {})).body.data).toMatchObject({ totals: { customers: 0, owedCents: 0 }, customers: [] });
    expect((await read(empty, 'jobs', RANGE)).body.data.totals).toEqual({ added: 0, completed: 0, cancelled: 0, averageDays: null });
  });

  it('are only for owners and admins, and only about their company', async () => {
    const admin = await createUserAndLogin(boss.companyId, 'admin');
    const reports = [['money', RANGE], ['owed', {}], ['jobs', RANGE]] as const;
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      const who = await createUserAndLogin(boss.companyId, role);
      for (const [name, query] of reports) expect((await read(who, name, query)).status, `${role} ${name}`).toBe(403);
    }
    for (const [name, query] of reports) {
      expect((await read(admin, name, query)).status).toBe(200);
      expect((await request(app).get(`/reports/${name}`)).status).toBe(401);
      expect((await read(boss, name, { ...query, company_id: rival.companyId })).status).toBe(400);
    }
    expect((await read(rival, 'money', RANGE)).body.data.totals).toMatchObject({ invoices: 1, billedCents: 7_000_000, payments: 0 });
    expect((await read(rival, 'owed', {})).body.data.customers).toMatchObject([{ name: 'Theirs' }]);
    expect((await read(rival, 'jobs', RANGE)).body.data.totals).toMatchObject({ added: 1, completed: 0, cancelled: 0 });
    for (const name of ['money', 'jobs']) expect((await read(boss, name, { from: '2026-04-01', to: '2026-03-31' })).status).toBe(400);
  });
});

describe('people, customers, and quotes', () => {
  let boss: Session;
  let rival: Session;
  let ids: Record<'ann' | 'bob' | 'cat', string>;
  const RANGE = { from: '2026-01-01', to: '2026-02-28', timeZone: 'America/Chicago' };
  const read = async (s: Session, name: string, query: Record<string, string> = RANGE) => {
    const res = await request(app).get(`/reports/${name}`).query(query).set(bearer(s));
    expect(res.status, res.text).toBe(200);
    return res.body.data;
  };
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    boss = await registerCompany('rep-f');
    rival = await registerCompany('rep-g');
    const company_id = boss.companyId;
    const person = (first_name: string, created_at: string, company = company_id) => insertRow('customers', { company_id: company, first_name, created_at });
    ids = {
      ann: await person('Ann', '2026-01-05T12:00:00Z'),
      // Still February in Chicago.
      bob: await person('Bob', '2026-03-01T05:59:00Z'),
      cat: await person('Cat', '2025-12-01T12:00:00Z'),
    };
    const theirs = await person('Theirs', '2026-01-05T12:00:00Z', rival.companyId);
    const lead = (await createUserAndLogin(company_id, 'employee')).profileId;
    const helper = (await createUserAndLogin(company_id, 'employee')).profileId;
    const sub = (await createUserAndLogin(company_id, 'contractor')).profileId;
    const job = (customer_id: string, status: string, completed_at: string | null, more: Record<string, unknown> = {}) =>
      insertRow('jobs', { company_id, customer_id, title: 'x', status, completed_at, ...more });
    const first = await job(ids.ann, 'completed', '2026-01-10T12:00:00Z', { amount_cents: 10_000, assigned_employee_id: lead, contractor_id: sub });
    await insertRow('job_crew', { company_id, job_id: first, employee_id: helper, position: 1 });
    await job(ids.ann, 'completed', '2026-02-10T12:00:00Z', { assigned_employee_id: lead });
    await job(ids.bob, 'completed', '2026-02-11T12:00:00Z', { amount_cents: 700 });
    await job(ids.bob, 'scheduled', null, { assigned_employee_id: helper });
    await job(ids.cat, 'completed', new Date().toISOString(), { amount_cents: 5, assigned_employee_id: lead });

    let number = 7000;
    const invoice = (customer_id: string, status: string, issued_on: string, total: number, company = company_id) =>
      insertRow('invoices', { company_id: company, customer_id, number: ++number, status, issued_on, due_on: '2027-01-01', subtotal_cents: total, tax_cents: 0, total_cents: total, voided_at: status === 'void' ? '2026-02-01' : null });
    await invoice(ids.ann, 'sent', '2026-01-01', 3000);
    await invoice(ids.ann, 'sent', '2026-02-28', 1000);
    await invoice(ids.bob, 'sent', '2026-01-15', 9000);
    await invoice(ids.cat, 'sent', '2026-03-01', 50_000);
    await invoice(ids.cat, 'void', '2026-01-15', 50_000);
    await invoice(ids.cat, 'draft', '2026-01-15', 50_000);
    await invoice(theirs, 'sent', '2026-01-15', 70_000, rival.companyId);

    const quote = (customer_id: string, status: string, issued_on: string, cents: number, expires_on = '2026-03-01', answered_at: string | null = null, company = company_id) =>
      insertRow('quotes', { company_id: company, customer_id, number: ++number, title: 'Q', status, issued_on, expires_on, subtotal_cents: cents, tax_cents: 0, total_cents: cents, sent_at: '2026-01-02T12:00:00Z', answered_at, answered_by: answered_at && 'company' });
    await quote(ids.ann, 'accepted', '2026-01-01', 1000, undefined, '2026-01-03T12:00:00Z');
    await quote(ids.ann, 'accepted', '2026-02-28', 2000, undefined, '2026-01-06T12:00:00Z');
    await quote(ids.bob, 'declined', '2026-01-20', 4000, undefined, '2026-01-06T12:00:00Z');
    await quote(ids.bob, 'sent', '2026-01-20', 8000, day(2));
    await quote(ids.bob, 'sent', '2026-01-20', 16_000, day(-2));
    await quote(ids.bob, 'draft', '2026-01-20', 32_000);
    await quote(ids.bob, 'sent', '2026-03-01', 32_000, day(2));
    await quote(theirs, 'sent', '2026-01-20', 64_000, day(2), null, rival.companyId);
  });

  it('give a job to everyone who was on it', async () => {
    const { totals, employees, contractors } = await read(boss, 'people');
    expect(totals).toEqual({ jobs: 3, priceCents: 10_700, withoutPrice: 1, withNobody: 1 });
    expect(employees).toMatchObject([{ jobs: 2, priceCents: 10_000 }, { jobs: 1, priceCents: 10_000 }]);
    expect(contractors).toMatchObject([{ jobs: 1, priceCents: 10_000 }]);
  });

  it('show the best, the new, and the quiet customers', async () => {
    const { totals, months, best, quiet } = await read(boss, 'customers');
    expect(totals).toMatchObject({ added: 2, billedCustomers: 2, billedCents: 13_000 });
    expect(months).toEqual([{ month: '2026-01', added: 1 }, { month: '2026-02', added: 1 }]);
    expect(best).toEqual([
      { id: ids.bob, name: 'Bob', invoices: 1, billedCents: 9000 },
      { id: ids.ann, name: 'Ann', invoices: 2, billedCents: 4000 },
    ]);
    // Bob has a job coming up, and Cat was just visited.
    expect(quiet).toEqual({ days: 90, total: 1, items: [{ id: ids.ann, name: 'Ann', lastJobAt: '2026-02-10T12:00:00.000Z' }] });
  });

  it('say what became of the quotes', async () => {
    const { totals, outcomes, months, waiting } = await read(boss, 'quotes');
    expect(totals).toMatchObject({ quotes: 5, cents: 31_000 });
    expect(totals.averageDays).toBeCloseTo(3, 5);
    expect(outcomes).toEqual([
      { outcome: 'accepted', quotes: 2, cents: 3000 },
      { outcome: 'declined', quotes: 1, cents: 4000 },
      { outcome: 'waiting', quotes: 1, cents: 8000 },
      { outcome: 'expired', quotes: 1, cents: 16_000 },
    ]);
    expect(months).toEqual([{ month: '2026-01', quotes: 4, accepted: 1 }, { month: '2026-02', quotes: 1, accepted: 1 }]);
    expect(waiting).toMatchObject([{ customerName: 'Bob', cents: 8000, expiresOn: day(2) }]);
  });

  it('start at zero', async () => {
    const empty = await registerCompany('rep-h');
    expect(await read(empty, 'people')).toMatchObject({ totals: { jobs: 0, priceCents: 0 }, employees: [], contractors: [] });
    expect(await read(empty, 'customers')).toMatchObject({ totals: { customers: 0, added: 0, billedCents: 0 }, best: [], quiet: { total: 0, items: [] } });
    expect(await read(empty, 'quotes')).toMatchObject({ totals: { quotes: 0, averageDays: null }, waiting: [] });
  });

  it('are only for owners and admins, and only about their company', async () => {
    const admin = await createUserAndLogin(boss.companyId, 'admin');
    const others = await Promise.all((['employee', 'contractor', 'customer'] as const).map((role) => createUserAndLogin(boss.companyId, role)));
    for (const name of ['people', 'customers', 'quotes']) {
      const get = (s: Session, query: object = RANGE) => request(app).get(`/reports/${name}`).query(query).set(bearer(s));
      expect((await get(admin)).status).toBe(200);
      for (const who of others) expect((await get(who)).status, name).toBe(403);
      expect((await request(app).get(`/reports/${name}`)).status).toBe(401);
      expect((await get(boss, { ...RANGE, company_id: rival.companyId })).status).toBe(400);
      expect((await get(boss, { ...RANGE, to: '2025-01-01' })).status).toBe(400);
      expect(JSON.stringify(await read(boss, name))).not.toContain('Theirs');
    }
    expect((await read(rival, 'people')).totals.jobs).toBe(0);
    expect((await read(rival, 'customers')).best).toMatchObject([{ name: 'Theirs' }]);
    expect((await read(rival, 'quotes')).totals).toMatchObject({ quotes: 1, cents: 64_000 });
  });
});
