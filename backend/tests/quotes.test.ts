import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { settleBackground } from '../src/lib/background.ts';
import { MAX_PER_DOCUMENT_PER_DAY } from '../src/lib/customer-emails.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

const MISSING = '00000000-0000-4000-8000-000000000000';
const TO = 'pat@example.test';
type Member = Session & { profileId: string | null };

let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;
let otherCustomerId: string;
let neighborId: string;

beforeAll(async () => {
  owner = await registerCompany('quo-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('quo-b');
  otherCustomerId = await insertRow('customers', { company_id: other.companyId, business_name: 'Foreign' });
  neighborId = await insertRow('customers', { company_id: owner.companyId, business_name: 'Neighbor' });
  await pool.query("UPDATE customers SET address_line1 = '1 Main St', city = 'Austin' WHERE id = $1", [customer.profileId]);
});
afterEach(() => vi.restoreAllMocks());

const call = (s: Session, method: 'get' | 'post' | 'patch' | 'delete', path = '', body?: object) =>
  request(app)[method](`/quotes${path}`).set(bearer(s)).send(body);
const answer = (s: Session, id: string, what: 'accept' | 'decline', revision = 1) =>
  call(s, 'post', `/${id}/${what}`, { revision });
const link = (path: string, body: object) => request(app).post(`/public/quote${path}`).send(body);
const lastToken = () => /\/quote#token=(\S+)/.exec(sentEmails.at(-1)!.text)![1]!;
const read = async (id: string) => (await call(owner, 'get', `/${id}`)).body.data;
const jobsNamed = async (title: string) =>
  (await pool.query('SELECT * FROM jobs WHERE company_id = $1 AND title = $2', [owner.companyId, title])).rows;

const draft = (changes: Record<string, unknown> = {}) => ({
  customerId: customer.profileId,
  title: 'New heater',
  issuedOn: '2027-01-01',
  expiresOn: '2999-01-31',
  items: [
    { description: 'Heater', quantity: 1, unitPriceCents: 100_000 },
    { description: 'Labor', quantity: 2.5, unitPriceCents: 9999, taxable: false },
  ],
  taxMillipercent: 8250,
  ...changes,
});

async function make(changes: Record<string, unknown> = {}, send = false) {
  const res = await call(owner, 'post', '', draft(changes));
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  if (send) await call(owner, 'post', `/${res.body.data.id}/send`);
  return res.body.data;
}

describe('creating and editing', () => {
  it('makes a numbered draft and works out the totals itself', async () => {
    const first = await make({ depositCents: 5000 });
    expect(first).toMatchObject({
      status: 'draft',
      revision: 1,
      title: 'New heater',
      customerName: 'Test customer',
      subtotalCents: 124_998,
      taxCents: 8250,
      totalCents: 133_248,
      depositCents: 5000,
      jobId: null,
    });
    expect((await make()).number).toBe(first.number + 1);
    expect((await call(other, 'post', '', draft({ customerId: otherCustomerId }))).body.data.number).toBe(1001);
  });

  it('refuses bad input and foreign customers', async () => {
    const bad = [
      { items: [] },
      { title: ' ' },
      { expiresOn: '2026-12-31' },
      { depositCents: 99_999_999 },
      { totalCents: 1 },
      { status: 'accepted' },
      { jobId: MISSING },
      { company_id: other.companyId },
      { companyId: other.companyId },
    ];
    for (const changes of bad) expect((await call(owner, 'post', '', draft(changes))).status, JSON.stringify(changes)).toBe(400);
    const { id } = await make();
    for (const customerId of [MISSING, otherCustomerId]) {
      for (const res of [await call(owner, 'post', '', draft({ customerId })), await call(owner, 'patch', `/${id}`, { customerId })]) {
        expect(res.status).toBe(422);
        expect(res.body.error).toMatchObject({ code: 'INVALID_REFERENCE', details: { field: 'customerId' } });
      }
    }
  });

  it('takes a discount off, shows it on the link, and gives the job the lower price', async () => {
    const { id } = await make({ title: 'Discounted', discountMillipercent: 10_000 });
    const totals = { subtotalCents: 124_998, discountCents: 12_500, taxCents: 7425, totalCents: 119_923 };
    expect(await read(id)).toMatchObject({ ...totals, discountMillipercent: 10_000 });
    await call(owner, 'post', `/${id}/email`, { email: TO });
    const token = lastToken();
    expect((await link('', { token })).body.data).toMatchObject({ ...totals, discountMillipercent: 10_000 });
    expect((await call(owner, 'patch', `/${id}`, { discountCents: 998 })).body.data).toMatchObject({ revision: 2, discountCents: 998 });
    const { totalCents } = await read(id);
    expect((await link('/accept', { token, revision: 1 })).status).toBe(409);
    expect((await link('/accept', { token, revision: 2 })).status).toBe(200);
    expect(await jobsNamed('Discounted')).toMatchObject([{ amount_cents: totalCents }]);
  });

  it('gives every edit a new revision', async () => {
    const { id } = await make({}, true);
    const res = await call(owner, 'patch', `/${id}`, { items: [{ description: 'All', quantity: 1, unitPriceCents: 500 }], taxMillipercent: 0 });
    expect(res.body.data).toMatchObject({ status: 'sent', revision: 2, totalCents: 500 });
    expect(res.body.data.items).toHaveLength(1);
    expect((await call(owner, 'patch', `/${id}`, { expiresOn: '2026-01-01' })).status).toBe(400);
    expect((await call(owner, 'patch', `/${id}`, { depositCents: 501 })).status).toBe(400);
    expect((await call(owner, 'patch', `/${id}`, { customerId: neighborId })).status).toBe(409);
    expect((await call(owner, 'patch', `/${id}`, {})).status).toBe(400);
  });
});

describe('answering', () => {
  it('turns an accepted quote into a job, without telling contractors the price', async () => {
    const { id, totalCents } = await make({ title: 'Accepted by customer', message: 'SECRET' }, true);
    const res = await answer(customer, id, 'accept');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'accepted', answeredBy: 'customer', jobTitle: 'Accepted by customer' });
    const [job, ...more] = await jobsNamed('Accepted by customer');
    expect(more).toEqual([]);
    expect(job).toMatchObject({
      id: res.body.data.jobId,
      customer_id: customer.profileId,
      status: 'new',
      amount_cents: totalCents,
      description: 'Heater\n2.5 x Labor',
      service_address: '1 Main St, Austin',
    });
    for (const again of ['accept', 'decline'] as const) expect((await answer(customer, id, again)).status).toBe(409);
    expect((await call(owner, 'patch', `/${id}`, { title: 'x' })).status).toBe(409);
    expect((await call(owner, 'delete', `/${id}`)).status).toBe(409);
    expect((await call(owner, 'post', `/${id}/email`, { email: TO })).status).toBe(409);
    expect((await call(owner, 'get', `?jobId=${job.id}`)).body.data.items.map((q: { id: string }) => q.id)).toEqual([id]);
  });

  it('makes one job when two answers arrive at once', async () => {
    const { id } = await make({ title: 'Twice' }, true);
    const results = await Promise.all([answer(customer, id, 'accept'), answer(owner, id, 'accept')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await jobsNamed('Twice')).toHaveLength(1);
  });

  it('refuses an answer to an older version', async () => {
    const { id } = await make({ title: 'Changed' }, true);
    await call(owner, 'patch', `/${id}`, { taxMillipercent: 10_000 });
    for (const who of [customer, owner]) expect((await answer(who, id, 'accept', 1)).status).toBe(409);
    expect((await call(customer, 'post', `/${id}/accept`, {})).status).toBe(400);
    expect(await jobsNamed('Changed')).toHaveLength(0);
    expect((await answer(customer, id, 'accept', 2)).status).toBe(200);
  });

  it('lets a customer accept until it expires, and the company also later', async () => {
    const { id } = await make({ issuedOn: '2020-01-01', expiresOn: '2020-01-02' }, true);
    expect((await answer(customer, id, 'accept')).body.error.message).toMatch(/expired/);
    expect((await answer(admin, id, 'accept')).body.data).toMatchObject({ status: 'accepted', answeredBy: 'company' });
  });

  it('needs the quote to be sent first', async () => {
    const { id } = await make();
    expect((await answer(owner, id, 'accept')).status).toBe(409);
    expect((await answer(customer, id, 'accept')).status).toBe(404);
  });

  it('makes a declined quote a draft again when edited', async () => {
    const { id } = await make({ title: 'Too much' }, true);
    expect((await answer(customer, id, 'decline')).body.data).toMatchObject({ status: 'declined', jobId: null });
    expect(await jobsNamed('Too much')).toHaveLength(0);
    expect((await answer(customer, id, 'accept')).status).toBe(409);
    const res = await call(owner, 'patch', `/${id}`, { taxMillipercent: 0 });
    expect(res.body.data).toMatchObject({ status: 'draft', answeredAt: null, answeredBy: null, revision: 2 });
    expect((await call(customer, 'get', `/${id}`)).status).toBe(404);
    expect((await call(owner, 'post', `/${id}/send`)).body.data.status).toBe('sent');
    expect((await call(owner, 'post', `/${id}/send`)).status).toBe(409);
  });

  it('stays on record when its job is deleted, and keeps its customer', async () => {
    const customerId = await insertRow('customers', { company_id: owner.companyId, business_name: 'Quoted' });
    const { id } = await make({ customerId }, true);
    const { jobId } = (await answer(owner, id, 'accept')).body.data;
    expect((await request(app).delete(`/jobs/${jobId}`).set(bearer(owner))).status).toBe(200);
    expect(await read(id)).toMatchObject({ status: 'accepted', jobId: null });
    const res = await request(app).delete(`/customers/${customerId}`).set(bearer(owner));
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/quotes/);
  });

  it('hides the title of a job that moved to another customer', async () => {
    const { id } = await make({}, true);
    const { jobId } = (await answer(customer, id, 'accept')).body.data;
    await pool.query("UPDATE jobs SET customer_id = $1, place_id = NULL, title = 'PRIVATE' WHERE id = $2", [neighborId, jobId]);
    const res = await call(customer, 'get', `/${id}`);
    expect(res.body.data).toMatchObject({ jobId: null, jobTitle: null });
    expect(res.text).not.toContain('PRIVATE');
    // Or an invoice for the new customer would start from this quote.
    expect((await call(owner, 'get', `?jobId=${jobId}`)).body.data.pagination.total).toBe(0);
  });
});

describe('private links', () => {
  const email = (id: string) => call(owner, 'post', `/${id}/email`, { email: TO });

  it('opens and accepts the quote without a login or any ids', async () => {
    const { id, number } = await make({ title: 'By link', message: 'SECRET MESSAGE' });
    const res = await email(id);
    expect(res.body.data).toMatchObject({ status: 'sent', emailedTo: TO });
    expect(res.text).not.toContain(lastToken());
    const sent = sentEmails.at(-1)!;
    expect(sent).toMatchObject({ to: TO, subject: `Quote #${number} from quo-a Services` });
    expect(sent.text).toContain('$1,332.48');
    for (const typed of ['SECRET MESSAGE', 'By link', 'Heater', 'Test customer']) expect(sent.text).not.toContain(typed);

    const token = lastToken();
    const seen = await link('', { token });
    expect(seen.body.data).toMatchObject({ number, title: 'By link', status: 'sent', revision: 1, message: 'SECRET MESSAGE' });
    expect((await link('/accept', { token, revision: 2 })).status).toBe(409);
    expect((await link('/accept', { token })).status).toBe(400);
    const accepted = await link('/accept', { token, revision: 1 });
    expect(accepted.body.data.status).toBe('accepted');
    for (const body of [seen.body.data, accepted.body.data]) {
      for (const hidden of ['id', 'customerId', 'jobId', 'customerEmail', 'emailedTo', 'companyId']) {
        expect(body).not.toHaveProperty(hidden);
      }
    }
    expect(await read(id)).toMatchObject({ answeredBy: 'customer', jobTitle: 'By link' });
    expect((await link('/decline', { token, revision: 1 })).status).toBe(409);
  });

  it('turns old links off after a new email, and after a declined quote is edited', async () => {
    const { id } = await make();
    await email(id);
    const first = lastToken();
    await email(id);
    const second = lastToken();
    expect((await link('', { token: first })).status).toBe(404);
    expect((await link('/accept', { token: first, revision: 1 })).status).toBe(404);
    expect((await link('/decline', { token: second, revision: 1 })).body.data.status).toBe('declined');
    await call(owner, 'patch', `/${id}`, { message: 'New price' });
    await call(owner, 'post', `/${id}/send`);
    expect((await link('', { token: second })).status).toBe(404);
    expect((await link('', { token: 'made-up' })).status).toBe(404);
    // An invoice link is not a quote link.
    expect((await request(app).post('/public/invoice').send({ token: second })).status).toBe(404);
  });

  it('changes nothing when the email cannot be sent, and has limits', async () => {
    const { id } = await make();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    expect((await email(id)).status).toBe(502);
    expect(await read(id)).toMatchObject({ status: 'draft', emailedAt: null });
    for (let i = 0; i < MAX_PER_DOCUMENT_PER_DAY; i++) expect((await email(id)).status).toBe(200);
    expect((await email(id)).status).toBe(429);
  });
});

describe('following up on a quote', () => {
  const remind = (id: string, s: Session = owner, body: object = { email: TO, timeZone: 'UTC' }) => call(s, 'post', `/${id}/remind`, body);

  it('emails a new link that can be answered, and remembers when', async () => {
    const { id, number } = await make({ title: 'TYPED', message: 'SECRET' }, true);
    await pool.query("UPDATE quotes SET expires_on = '2099-01-31' WHERE id = $1", [id]);
    const res = await remind(id);
    expect(res.status, res.text).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'sent', emailedTo: TO, remindedAt: expect.any(String) });
    const sent = sentEmails.at(-1)!;
    expect(sent.subject).toBe(`Reminder: quote #${number} from quo-a Services`);
    expect(sent.text).toContain('January 31, 2099');
    for (const typed of ['TYPED', 'SECRET', 'Heater', 'Test customer']) expect(sent.text).not.toContain(typed);
    expect((await call(customer, 'get', `/${id}`)).text).not.toContain('remindedAt');
    expect((await link('/accept', { token: lastToken(), revision: 1 })).status).toBe(200);
    expect((await remind(id)).status).toBe(409);
  });

  it('refuses drafts and expired quotes, and other people', async () => {
    const draft = await make();
    expect((await remind(draft.id)).status).toBe(409);
    const { id } = await make({}, true);
    await pool.query("UPDATE quotes SET issued_on = '2020-01-01', expires_on = '2020-01-31' WHERE id = $1", [id]);
    expect((await remind(id)).status).toBe(409);
    expect((await remind(id, other)).status).toBe(404);
    expect((await remind(id, customer)).status).toBe(403);
    expect((await remind(id, owner, { email: TO })).status).toBe(400);
  });
});

describe('telling the company about an answer', () => {
  const setting = (on: boolean, s = owner) =>
    request(app).patch('/auth/company').set(bearer(s)).send({ emailAdminsOnQuoteAnswer: on });
  /** The emails that an action causes. */
  async function emailsFrom(act: () => PromiseLike<{ status: number }>, status = 200) {
    await settleBackground();
    const before = sentEmails.length;
    expect((await act()).status).toBe(status);
    await settleBackground();
    return sentEmails.slice(before);
  }

  it('emails the owner, without any typed text', async () => {
    const { id, number } = await make({ title: 'TYPED', message: 'SECRET' }, true);
    const [email, ...more] = await emailsFrom(() => answer(customer, id, 'accept'));
    expect(more).toEqual([]);
    expect(email).toMatchObject({ to: owner.email, subject: `Quote #${number} was accepted` });
    expect(email!.text).toContain('$1,332.48');
    expect(email!.text).toContain(`/quotes/${id}`);
    for (const typed of ['TYPED', 'SECRET', 'Heater', 'Test customer', 'quo-a']) expect(email!.text).not.toContain(typed);
    expect(await emailsFrom(() => answer(customer, id, 'decline'), 409)).toEqual([]);
  });

  it('works from a private link too', async () => {
    const { id, number } = await make();
    await call(owner, 'post', `/${id}/email`, { email: TO });
    const token = lastToken();
    const emails = await emailsFrom(() => link('/decline', { token, revision: 1 }));
    expect(emails).toMatchObject([{ to: owner.email, subject: `Quote #${number} was declined` }]);
  });

  it('includes active admins of this company only when turned on', async () => {
    const inactive = await createUserAndLogin(owner.companyId, 'admin');
    await pool.query('UPDATE employees SET is_active = false WHERE id = $1', [inactive.profileId]);
    await createUserAndLogin(other.companyId, 'admin');
    const recipients = async () => {
      const { id } = await make({}, true);
      return (await emailsFrom(() => answer(customer, id, 'decline'))).map((e) => e.to).sort();
    };
    expect((await setting(true, other)).status).toBe(200);
    expect(await recipients()).toEqual([owner.email]);
    expect((await setting(true, admin)).status).toBe(403);
    expect((await setting(true)).body.data.emailAdminsOnQuoteAnswer).toBe(true);
    expect(await recipients()).toEqual([admin.email, owner.email].sort());
    await setting(false);
    expect(await recipients()).toEqual([owner.email]);
  });

  it('sends nothing for an answer the company records', async () => {
    const { id } = await make({}, true);
    expect(await emailsFrom(() => answer(admin, id, 'accept'))).toEqual([]);
  });

  it('keeps the answer when the email fails', async () => {
    const { id } = await make({}, true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValue(new Error('down'));
    expect(await emailsFrom(() => answer(customer, id, 'accept'))).toEqual([]);
    expect(await read(id)).toMatchObject({ status: 'accepted' });
  });

  it('never shows the setting to customers', async () => {
    const { id } = await make({}, true);
    expect((await call(customer, 'get', `/${id}`)).text).not.toContain('emailAdmins');
  });
});

describe('listing', () => {
  it('filters by status, customer, number, title, and name', async () => {
    const customerId = await insertRow('customers', { company_id: owner.companyId, business_name: 'Filter Person' });
    const old = await make({ customerId, title: 'Old roof', issuedOn: '2020-01-01', expiresOn: '2020-01-02' }, true);
    const open = await make({ customerId }, true);
    const ids = async (query: string) =>
      (await call(owner, 'get', `?customerId=${customerId}&${query}`)).body.data.items.map((q: { id: string }) => q.id);
    expect(await ids('')).toEqual([open.id, old.id]);
    expect(await ids('status=expired&timeZone=America/Chicago')).toEqual([old.id]);
    expect(await ids('status=draft')).toEqual([]);
    expect(await ids('search=roof')).toEqual([old.id]);
    expect(await ids(`search=%23${open.number}`)).toEqual([open.id]);
    expect(await ids('search=filter')).toHaveLength(2);
    expect((await call(owner, 'get', '?status=void')).status).toBe(400);
  });
});

describe('who may do what', () => {
  it('keeps employees, contractors, and guests out', async () => {
    const { id } = await make({}, true);
    for (const who of [employee, contractor]) {
      expect((await call(who, 'get')).status).toBe(403);
      expect((await call(who, 'get', `/${id}`)).status).toBe(403);
      expect((await call(who, 'post', '', draft())).status).toBe(403);
      expect((await call(who, 'patch', `/${id}`, { title: 'x' })).status).toBe(403);
      expect((await call(who, 'post', `/${id}/send`)).status).toBe(403);
      expect((await call(who, 'post', `/${id}/email`, { email: TO })).status).toBe(403);
      for (const what of ['accept', 'decline'] as const) expect((await answer(who, id, what)).status).toBe(403);
      expect((await call(who, 'delete', `/${id}`)).status).toBe(403);
    }
    expect((await request(app).get('/quotes')).status).toBe(401);
  });

  it('shows a customer only their own quotes, never a draft or the emailed address', async () => {
    const hidden = await make();
    const mine = await make();
    await call(owner, 'post', `/${mine.id}/email`, { email: TO });
    const neighbors = await make({ customerId: neighborId }, true);

    const res = await call(customer, 'get', '?pageSize=100');
    const items = res.body.data.items as { id: string; customerId: string; status: string }[];
    expect(items.map((q) => q.id)).toContain(mine.id);
    expect(items.every((q) => q.customerId === customer.profileId && q.status !== 'draft')).toBe(true);
    expect(res.body.data.pagination.total).toBe(items.length);
    expect(res.text).not.toContain(TO);
    expect((await call(customer, 'get', `/${mine.id}`)).text).not.toContain(TO);

    for (const { id } of [hidden, neighbors]) {
      expect((await call(customer, 'get', `/${id}`)).status).toBe(404);
      expect((await answer(customer, id, 'accept')).status).toBe(404);
    }
    expect((await call(customer, 'post', '', draft())).status).toBe(403);
    expect((await call(customer, 'patch', `/${mine.id}`, { title: 'x' })).status).toBe(403);
    expect((await call(customer, 'delete', `/${mine.id}`)).status).toBe(403);
    expect((await answer(customer, mine.id, 'decline')).text).not.toContain(TO);
  });

  it('deletes drafts only', async () => {
    const { id } = await make();
    expect((await call(owner, 'delete', `/${id}`)).body.data).toEqual({ id, deleted: true });
    expect((await call(owner, 'get', `/${id}`)).status).toBe(404);
    expect((await call(owner, 'delete', `/${(await make({}, true)).id}`)).status).toBe(409);
  });
});

describe('another company', () => {
  it('cannot find, change, answer, or delete a quote', async () => {
    const { id } = await make({ title: 'Mine' }, true);
    expect((await call(other, 'get', `/${id}`)).status).toBe(404);
    expect((await call(other, 'patch', `/${id}`, { title: 'x' })).status).toBe(404);
    expect((await call(other, 'post', `/${id}/send`)).status).toBe(404);
    expect((await call(other, 'post', `/${id}/email`, { email: TO })).status).toBe(404);
    for (const what of ['accept', 'decline'] as const) expect((await answer(other, id, what)).status).toBe(404);
    expect((await call(other, 'delete', `/${id}`)).status).toBe(404);
    expect(await read(id)).toMatchObject({ status: 'sent', title: 'Mine' });
    expect((await call(other, 'get', `?customerId=${customer.profileId}`)).body.data.pagination.total).toBe(0);
    expect((await call(owner, 'get', '/not-an-id')).status).toBe(400);
  });

  it('is kept apart by the database too', async () => {
    const quote = { company_id: owner.companyId, number: 9001, title: 'x', issued_on: '2027-01-01', expires_on: '2027-01-01' };
    const mine = { ...quote, subtotal_cents: 0, tax_cents: 0, total_cents: 0, customer_id: customer.profileId };
    expect(await pgErrorCode(insertRow('quotes', { ...mine, customer_id: otherCustomerId }))).toBe('23503');
    const job = await insertRow('jobs', { company_id: other.companyId, customer_id: otherCustomerId, title: 'Foreign' });
    const accepted = { status: 'accepted', answered_at: '2027-01-01', answered_by: 'company' };
    expect(await pgErrorCode(insertRow('quotes', { ...mine, ...accepted, job_id: job }))).toBe('23503');
    const { id } = await make();
    const item = { quote_id: id, position: 9, description: 'x', quantity: 1, unit_price_cents: 1, amount_cents: 1 };
    expect(await pgErrorCode(insertRow('quote_items', { ...item, company_id: other.companyId }))).toBe('23503');
  });
});
