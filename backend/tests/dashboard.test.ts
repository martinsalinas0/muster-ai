import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Member = Session & { profileId: string | null };

let owner: Session;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;

const get = (s: Session, query: Record<string, string> = {}) =>
  request(app).get('/dashboard').query(query).set(bearer(s));

/** Noon UTC, a number of days from today. */
const noon = (days: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, 12));
};
/** The middle of the month, a number of months ago. */
const midMonth = (ago: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - ago, 15, 12));
};
const monthName = (ago: number) => midMonth(ago).toISOString().slice(0, 7);

const addJob = (title: string, values: Record<string, unknown> = {}) =>
  insertRow('jobs', { company_id: owner.companyId, customer_id: customer.profileId, title, ...values });

beforeAll(async () => {
  owner = await registerCompany('dash-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('dash-b');

  const assigned = { assigned_employee_id: employee.profileId };
  await addJob('Unassigned', { amount_cents: 1000 });
  await addJob('Today', { ...assigned, status: 'scheduled', scheduled_start: noon(0), amount_cents: 2000 });
  await addJob('Spans today', { ...assigned, status: 'in_progress', scheduled_start: noon(-1), scheduled_end: noon(1) });
  await addJob('Late', { contractor_id: contractor.profileId, status: 'scheduled', scheduled_start: noon(-2) });
  await addJob('Tomorrow', { ...assigned, status: 'scheduled', scheduled_start: noon(1) });
  await addJob('Cancelled', { status: 'cancelled', scheduled_start: noon(0), amount_cents: 99 });
  const done = { status: 'completed' };
  await addJob('Done 1', { ...done, completed_at: midMonth(0), amount_cents: 2_000_000_000 });
  await addJob('Done 2', { ...done, completed_at: midMonth(0), amount_cents: 1_000_000_001 });
  await addJob('Done, no price', { ...done, completed_at: midMonth(0) });
  await addJob('Done last month', { ...done, completed_at: midMonth(1), amount_cents: 500 });
  await addJob('Done long ago', { ...done, completed_at: midMonth(6), amount_cents: 700 });
});

const titles = (jobs: { title: string }[]) => jobs.map((j) => j.title);

describe('GET /dashboard', () => {
  it('counts jobs and lists what is on today and what needs attention', async () => {
    const res = await get(owner);
    expect(res.status).toBe(200);
    const { counts, today, needsAttention } = res.body.data;
    expect(counts).toEqual({ new: 1, scheduled: 3, inProgress: 1, today: 2, late: 1, unassigned: 1, needsAttention: 2, problems: 0 });
    expect(titles(today)).toEqual(['Spans today', 'Today']);
    expect(titles(needsAttention)).toEqual(['Late', 'Unassigned']);
    expect(needsAttention[0]).toMatchObject({
      isLate: true,
      isUnassigned: false,
      customerName: 'Test customer',
      contractorName: 'Test contractor',
      assignedEmployeeName: null,
    });
    expect(needsAttention[1]).toMatchObject({ isLate: false, isUnassigned: true });
  });

  it('counts what the job lists show', async () => {
    const { counts, completed } = (await get(owner)).body.data;
    const list = async (view: string, who: Session = owner) =>
      (await request(app).get('/jobs').query({ view, timeZone: 'UTC', pageSize: '100' }).set(bearer(who))).body.data;
    const expected = { ...counts, needs_attention: counts.needsAttention, completed_this_month: completed.at(-1).jobs };
    for (const view of ['today', 'late', 'unassigned', 'needs_attention', 'problems', 'completed_this_month']) {
      const { items, pagination } = await list(view);
      expect([view, pagination.total]).toEqual([view, expected[view]]);
      expect(items).toHaveLength(pagination.total);
    }
    expect(titles((await list('late')).items)).toEqual(['Late']);
    expect((await list('open')).pagination.total).toBe(counts.new + counts.scheduled + counts.inProgress);
    // Each caller still gets only what they may see.
    expect(titles((await list('late', contractor)).items)).toEqual(['Late']);
    expect((await list('today', contractor)).items).toEqual([]);
    expect((await list('needs_attention', other)).items).toEqual([]);
    expect((await request(app).get('/jobs?view=secret').set(bearer(owner))).status).toBe(400);
  });

  it('adds up completed jobs by month, beyond 32 bits', async () => {
    const { completed, money } = (await get(owner)).body.data;
    expect(completed).toHaveLength(6);
    expect(completed[0]).toEqual({ month: monthName(5), jobs: 0 });
    expect(completed.slice(-2)).toEqual([
      { month: monthName(1), jobs: 1 },
      { month: monthName(0), jobs: 3 },
    ]);
    expect(money.openCents).toBe(3000);
    expect(money.completed.slice(-2)).toEqual([
      { month: monthName(1), cents: 500 },
      { month: monthName(0), cents: 3_000_000_001 },
    ]);
    // The job without a price does not pull the average down.
    expect(money.averageCents).toBe(1_500_000_001);
  });

  it('adds up unpaid, past due, and collected invoices', async () => {
    const add = (number: number, total_cents: number, values: Record<string, unknown>) =>
      insertRow('invoices', {
        company_id: owner.companyId,
        customer_id: customer.profileId,
        number,
        issued_on: '2020-01-01',
        due_on: '2020-01-31',
        subtotal_cents: total_cents,
        tax_cents: 0,
        total_cents,
        ...values,
      });
    const pay = (invoice_id: string, amount_cents: number, received_on: Date) =>
      insertRow('invoice_payments', { company_id: owner.companyId, invoice_id, amount_cents, received_on });
    await pay(await add(1, 150, { status: 'sent', paid_cents: 50 }), 50, midMonth(0));
    await add(2, 2_000_000_000, { status: 'sent', due_on: noon(2) });
    await add(3, 2_000_000_000, { status: 'sent', due_on: noon(2) });
    await pay(await add(4, 30, { status: 'paid', paid_at: midMonth(0), paid_cents: 30 }), 30, midMonth(0));
    await pay(await add(5, 50, { status: 'paid', paid_at: midMonth(0), paid_cents: 50 }), 50, midMonth(1));
    await add(6, 70, { status: 'draft' });
    await add(7, 90, { status: 'void', voided_at: noon(0) });
    expect((await get(owner)).body.data.money.invoices).toEqual({
      unpaidCount: 3,
      unpaidCents: 4_000_000_100,
      overdueCount: 1,
      overdueCents: 100,
      paidThisMonthCents: 80,
    });
    const paid = await request(app).get('/invoices?status=paid_this_month&timeZone=UTC').set(bearer(owner));
    expect(paid.body.data.items.map((i: { number: number }) => i.number)).toEqual([4, 1]);
  });

  it('counts customers and active people', async () => {
    const id = await insertRow('contractors', {
      company_id: owner.companyId,
      business_name: 'Gone',
      email: 'gone@example.test',
      is_active: false,
    });
    expect((await get(owner)).body.data.people).toEqual({ customers: 1, newCustomers: 1, employees: 1, contractors: 1 });
    await pool.query('DELETE FROM contractors WHERE id = $1', [id]);
  });

  it('gives employees everything except money', async () => {
    const res = await get(employee);
    expect(res.status).toBe(200);
    expect(res.body.data.counts.scheduled).toBe(3);
    expect(res.body.data).not.toHaveProperty('money');
    expect(res.text).not.toMatch(/cents/i);
  });

  it('refuses customers, contractors, and guests', async () => {
    expect((await get(customer)).status).toBe(403);
    expect((await get(contractor)).status).toBe(403);
    expect((await request(app).get('/dashboard')).status).toBe(401);
  });

  it('shows nothing of another company', async () => {
    const { data } = (await get(other)).body;
    expect(Object.values(data.counts).every((n) => n === 0)).toBe(true);
    expect(data.today).toEqual([]);
    expect(data.needsAttention).toEqual([]);
    expect(data.people).toEqual({ customers: 0, newCustomers: 0, employees: 0, contractors: 0 });
    expect(data.completed.every((m: { jobs: number }) => m.jobs === 0)).toBe(true);
    expect(data.money).toMatchObject({ openCents: 0, averageCents: null, invoices: { unpaidCount: 0, unpaidCents: 0 } });
    expect(data.money.completed.every((m: { cents: number }) => m.cents === 0)).toBe(true);
    expect((await get(other, { companyId: owner.companyId })).status).toBe(400);
  });

  it('starts the day in the given time zone', async () => {
    const zone = 'Pacific/Kiritimati';
    const { rows } = await pool.query<{ start: Date }>(
      `SELECT date_trunc('day', now() AT TIME ZONE $1) AT TIME ZONE $1 AS start`,
      [zone],
    );
    const start = rows[0]!.start.getTime();
    const customerId = await insertRow('customers', { company_id: other.companyId, business_name: 'Zoned' });
    const add = (title: string, at: number) =>
      insertRow('jobs', { company_id: other.companyId, customer_id: customerId, title, scheduled_start: new Date(at) });
    await add('Just before', start - 1000);
    await add('At midnight', start);
    await add('Next midnight', start + 86_400_000);
    expect(titles((await get(other, { timeZone: zone })).body.data.today)).toEqual(['At midnight']);
  });

  it('refuses time zones that do not exist', async () => {
    for (const timeZone of ['Mars/Base', '+05:00', '', "UTC'; --"]) {
      expect((await get(owner, { timeZone })).status, timeZone).toBe(400);
    }
  });
});
