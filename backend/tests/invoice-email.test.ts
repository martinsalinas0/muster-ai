import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { MAX_PER_COMPANY_PER_DAY, MAX_PER_DOCUMENT_PER_DAY, safeCompanyName } from '../src/lib/customer-emails.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

let owner: Session;
let other: Session;
let customer: Session & { profileId: string | null };

beforeAll(async () => {
  owner = await registerCompany('mail-a');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('mail-b');
});
afterEach(() => vi.restoreAllMocks());

const TO = 'pat@example.test';
const post = (path: string, body: object = {}, s = owner) => request(app).post(path).set(bearer(s)).send(body);
const open = (token: string) => request(app).post('/public/invoice').send({ token });
const email = (id: string, to = TO) => post(`/invoices/${id}/email`, { email: to });
const lastToken = () => /#token=(\S+)/.exec(sentEmails.at(-1)!.text)![1]!;

async function make(message = 'Thank you') {
  const res = await post('/invoices', {
    customerId: customer.profileId,
    issuedOn: '2027-01-01',
    dueOn: '2027-01-31',
    message,
    items: [{ description: 'Typed text', quantity: 1, unitPriceCents: 123456 }],
  });
  return res.body.data as { id: string; number: number };
}

describe('company names in emails', () => {
  it('keeps ordinary names and defuses the rest', () => {
    expect(safeCompanyName("O'Brien & Sons Heating, Inc.")).toBe("O'Brien & Sons Heating, Inc.");
    expect(safeCompanyName('Plomería Núñez')).toBe('Plomería Núñez');
    expect(safeCompanyName('Pay at https://evil.com/x now')).toBe('Pay at https evil com x now');
    expect(safeCompanyName('A\r\nBcc: x@y.com')).toBe('A Bcc x y com');
    expect(safeCompanyName('\u202E\u200B')).toBe('Your service company');
    expect(safeCompanyName('x'.repeat(200))).toHaveLength(60);
  });
});

describe('emailing an invoice', () => {
  it('sends a private link and marks the draft as sent', async () => {
    const { id, number } = await make('SECRET MESSAGE');
    const res = await email(id, ' Pat@Example.test ');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'sent', emailedTo: TO });
    expect(res.text).not.toContain(lastToken());

    const sent = sentEmails.at(-1)!;
    expect(sent).toMatchObject({ to: TO, subject: `Invoice #${number} from mail-a Services` });
    expect(sent.text).toContain('$1,234.56');
    expect(sent.text).toContain('January 31, 2027');
    for (const typed of ['SECRET MESSAGE', 'Typed text', 'Test customer']) expect(sent.text).not.toContain(typed);

    const seen = await open(lastToken());
    expect(seen.status).toBe(200);
    expect(seen.body.data).toMatchObject({ number, company: { name: 'mail-a Services' }, message: 'SECRET MESSAGE', totalCents: 123456 });
    for (const hidden of ['id', 'customerId', 'jobId', 'customerEmail', 'emailedTo', 'companyId']) {
      expect(seen.body.data).not.toHaveProperty(hidden);
    }
    const { rows } = await pool.query('SELECT link_token_hash FROM invoices WHERE id = $1', [id]);
    expect(rows[0].link_token_hash).not.toContain(lastToken());
  });

  it('turns the old link off when a new one is sent, and every link when voided', async () => {
    const { id } = await make();
    await email(id);
    const first = lastToken();
    await email(id);
    const second = lastToken();
    expect((await open(first)).status).toBe(404);
    expect((await open(second)).status).toBe(200);
    await post(`/invoices/${id}/void`);
    expect((await open(second)).status).toBe(404);
    expect((await email(id)).status).toBe(409);
    expect((await open('made-up')).status).toBe(404);
    expect((await request(app).post('/public/invoice').send({})).status).toBe(400);
  });

  it('changes nothing when the email cannot be sent', async () => {
    const { id } = await make();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const send = vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    const failed = await email(id);
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('EMAIL_FAILED');
    expect((await request(app).get(`/invoices/${id}`).set(bearer(owner))).body.data).toMatchObject({ status: 'draft', emailedAt: null });

    await email(id);
    const works = lastToken();
    send.mockRejectedValueOnce(new Error('down'));
    expect((await email(id)).status).toBe(502);
    expect((await open(works)).status).toBe(200);
  });

  it('limits emails per invoice and per company', async () => {
    const { id } = await make();
    for (let i = 0; i < MAX_PER_DOCUMENT_PER_DAY; i++) expect((await email(id)).status).toBe(200);
    const over = await email(id);
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe('RATE_LIMITED');

    const next = await make();
    expect((await email(next.id)).status).toBe(200);
    await pool.query('INSERT INTO customer_emails (company_id, document_id) SELECT $1, gen_random_uuid() FROM generate_series(1, $2::int)', [
      owner.companyId,
      MAX_PER_COMPANY_PER_DAY,
    ]);
    expect((await email(next.id)).status).toBe(429);
    await pool.query('DELETE FROM customer_emails WHERE company_id = $1', [owner.companyId]);
  });

  it('is only for managers of the same company, and hides the address from the customer', async () => {
    const { id } = await make();
    expect((await post(`/invoices/${id}/email`, { email: TO }, other)).status).toBe(404);
    expect((await post(`/invoices/${id}/email`, { email: TO }, customer)).status).toBe(403);
    const employee = await createUserAndLogin(owner.companyId, 'employee');
    expect((await post(`/invoices/${id}/email`, { email: TO }, employee)).status).toBe(403);
    expect((await email(id, 'nope')).status).toBe(400);
    await email(id);
    const seen = await request(app).get(`/invoices/${id}`).set(bearer(customer));
    expect(seen.status).toBe(200);
    expect(seen.text).not.toContain(TO);
    expect((await request(app).get('/invoices').set(bearer(customer))).text).not.toContain(TO);
  });

  it('never opens another company’s invoice through a shared hash', async () => {
    const theirs = await insertRow('customers', { company_id: other.companyId, business_name: 'Theirs' });
    const row = { company_id: other.companyId, customer_id: theirs, number: 1, issued_on: '2027-01-01', due_on: '2027-01-01' };
    await insertRow('invoices', { ...row, status: 'sent', subtotal_cents: 0, tax_cents: 0, total_cents: 0, link_token_hash: 'h' });
    await expect(
      pool.query("UPDATE invoices SET link_token_hash = 'h' WHERE company_id = $1", [owner.companyId]),
    ).rejects.toMatchObject({ code: '23505' });
  });
});

describe('reminding a customer to pay', () => {
  const remind = (id: string, s = owner, body: object = { email: TO, timeZone: 'UTC' }) => post(`/invoices/${id}/remind`, body, s);
  const pastDue = async () => {
    const made = await make('SECRET MESSAGE');
    await post(`/invoices/${made.id}/send`);
    await pool.query("UPDATE invoices SET issued_on = '2020-01-01', due_on = '2020-01-31' WHERE id = $1", [made.id]);
    return made;
  };

  it('emails what is still owed with a new link, and remembers when', async () => {
    const { id, number } = await pastDue();
    await post(`/invoices/${id}/payments`, { amountCents: 23456, receivedOn: '2020-02-01', method: 'cash' });
    const res = await remind(id);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'sent', emailedTo: TO, remindedAt: expect.any(String) });
    const sent = sentEmails.at(-1)!;
    expect(sent.subject).toBe(`Reminder: invoice #${number} from mail-a Services`);
    expect(sent.text).toContain('January 31, 2020');
    expect(sent.text).toContain('$1,000.00');
    for (const typed of ['SECRET MESSAGE', 'Typed text', 'Test customer']) expect(sent.text).not.toContain(typed);
    expect((await open(lastToken())).status).toBe(200);
    // An ordinary email later does not count as a reminder.
    const { remindedAt } = res.body.data;
    expect((await email(id)).body.data.remindedAt).toBe(remindedAt);
    expect(JSON.stringify((await request(app).get(`/invoices/${id}`).set(bearer(customer))).body)).not.toContain('remindedAt');
  });

  it('refuses one that is not past due, and leaves no trace when the email fails', async () => {
    const draft = await make();
    expect((await remind(draft.id)).status).toBe(409);
    await post(`/invoices/${draft.id}/send`);
    await pool.query("UPDATE invoices SET issued_on = '2020-01-01', due_on = (now() AT TIME ZONE 'UTC')::date WHERE id = $1", [draft.id]);
    expect((await remind(draft.id)).status).toBe(409);
    const { id } = await pastDue();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    expect((await remind(id)).status).toBe(502);
    expect((await request(app).get(`/invoices/${id}`).set(bearer(owner))).body.data.remindedAt).toBeNull();
    await post(`/invoices/${id}/payments`, { amountCents: 123456, receivedOn: '2020-02-01', method: 'cash' });
    expect((await remind(id)).status).toBe(409);
  });

  it('is only for managers of the same company', async () => {
    const { id } = await pastDue();
    const employee = await createUserAndLogin(owner.companyId, 'employee');
    expect((await remind(id, other)).status).toBe(404);
    expect((await remind(id, customer)).status).toBe(403);
    expect((await remind(id, employee)).status).toBe(403);
    expect((await remind(id, owner, { email: TO, timeZone: 'nowhere' })).status).toBe(400);
  });
});
