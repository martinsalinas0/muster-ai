import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_PER_DOCUMENT_PER_DAY } from '../src/lib/customer-emails.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

let owner: Session;
let other: Session;
let customer: Session & { profileId: string | null };

const TO = 'pat@example.test';
const get = (s: Session, id = customer.profileId) => request(app).get(`/customers/${id}/statement`).query({ timeZone: 'UTC' }).set(bearer(s));
const email = (s: Session, id = customer.profileId, body: object = { email: TO, timeZone: 'UTC' }) =>
  request(app).post(`/customers/${id}/statement/email`).set(bearer(s)).send(body);

const invoice = (company_id: string, customer_id: string, number: number, status: string, due_on: string, total_cents: number, paid_cents = 0) =>
  insertRow('invoices', { company_id, customer_id, number, status, issued_on: '2020-01-01', due_on, subtotal_cents: total_cents, tax_cents: 0, total_cents, paid_cents, message: 'SECRET',
    sent_at: status === 'draft' ? null : '2020-01-01', paid_at: status === 'paid' ? '2020-01-02' : null, voided_at: status === 'void' ? '2020-01-02' : null });

beforeAll(async () => {
  owner = await registerCompany('sta-a');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('sta-b');
  const [c, id] = [owner.companyId, customer.profileId!];
  await invoice(c, id, 3, 'sent', '2099-01-31', 5_000);
  await invoice(c, id, 2, 'sent', '2020-01-31', 10_000, 2_500);
  await invoice(c, id, 1, 'paid', '2020-01-31', 7_777, 7_777);
  await invoice(c, id, 4, 'draft', '2020-01-31', 8_888);
  await invoice(c, id, 5, 'void', '2020-01-31', 9_999);
  const neighbor = await insertRow('customers', { company_id: c, business_name: 'Neighbor' });
  await invoice(c, neighbor, 6, 'sent', '2020-01-31', 6_666);
});
afterEach(() => vi.restoreAllMocks());

describe('a customer’s statement', () => {
  it('lists what was sent and is still owed, the oldest first', async () => {
    const res = await get(owner);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data).toMatchObject({
      company: { name: 'sta-a Services' },
      customer: { id: customer.profileId },
      invoices: [
        { number: 2, dueOn: '2020-01-31', totalCents: 10_000, paidCents: 2_500, owedCents: 7_500, isPastDue: true },
        { number: 3, dueOn: '2099-01-31', owedCents: 5_000, isPastDue: false },
      ],
      owedCents: 12_500,
      pastDueCents: 7_500,
    });
    expect(res.body.data.invoices).toHaveLength(2);
  });

  it('is emailed without links or typed text', async () => {
    const res = await email(owner);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data).toEqual({ emailedTo: TO });
    const sent = sentEmails.at(-1)!;
    expect(sent).toMatchObject({ to: TO, subject: 'Statement from sta-a Services' });
    expect(sent.text).toContain('Invoice #2, was due January 31, 2020: $75.00');
    expect(sent.text).toContain('Invoice #3, due January 31, 2099: $50.00');
    expect(sent.text).toContain('Total owed: $125.00');
    expect(sent.text).not.toMatch(/SECRET|Test customer|http|\$66\.66/);
  });

  it('is not sent when nothing is owed, does not count a failed email, and has limits', async () => {
    const paidUp = await insertRow('customers', { company_id: owner.companyId, business_name: 'Paid up' });
    expect((await get(owner, paidUp)).body.data).toMatchObject({ invoices: [], owedCents: 0 });
    expect((await email(owner, paidUp)).status).toBe(409);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    expect((await email(owner)).status).toBe(502);
    // One was sent by the test before.
    for (let i = 1; i < MAX_PER_DOCUMENT_PER_DAY; i++) expect((await email(owner)).status).toBe(200);
    expect((await email(owner)).status).toBe(429);
  });

  it('is only for managers of the same company', async () => {
    expect((await get(await createUserAndLogin(owner.companyId, 'admin'))).status).toBe(200);
    for (const who of [await createUserAndLogin(owner.companyId, 'employee'), await createUserAndLogin(owner.companyId, 'contractor'), customer]) {
      expect([(await get(who)).status, (await email(who)).status]).toEqual([403, 403]);
    }
    expect([(await get(other)).status, (await email(other)).status]).toEqual([404, 404]);
    expect((await request(app).get(`/customers/${customer.profileId}/statement`)).status).toBe(401);
    expect((await get(owner, 'nope')).status).toBe(400);
    expect((await email(owner, undefined, { email: TO })).status).toBe(400);
    expect((await email(owner, undefined, { email: 'nope', timeZone: 'UTC' })).status).toBe(400);
  });
});
