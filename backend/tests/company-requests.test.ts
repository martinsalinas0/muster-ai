import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { setOperator } from '../src/db/operator.ts';
import { pool } from '../src/db/pool.ts';
import { settleBackground } from '../src/lib/background.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import { MAX_FROM_FORM_PER_DAY, MAX_NOTICES_PER_DAY } from '../src/modules/company-requests/company-requests.service.ts';
import { PASSWORD, bearer, createUserAndLogin, login, registerCompany, uniqueEmail, type Session } from './setup/helpers.ts';
import { pgErrorCode } from './setup/sql.ts';

const app = createApp({ workRequestLimit: 10_000 });
let operator: Session;
let owner: Session;

const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, who: Session | null, body?: object) => {
  const req = request(app)[method](path);
  if (who) void req.set(bearer(who));
  return body ? req.send(body) : req;
};
const form = (extra: object = {}) => ({
  firstName: 'Zed', lastName: 'Quill', companyName: 'Quill Roofing', email: uniqueEmail('asks'), ...extra,
});
const ask = (body: object) => call('post', '/public/access-request', null, body);
const count = async (table: string) => (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
const byEmail = async (email: string) => (await pool.query('SELECT * FROM company_requests WHERE email = $1', [email])).rows[0];
/** The token in the newest invitation sent to an address. */
const tokenFor = (email: string) =>
  sentEmails.findLast(({ to }) => to === email)?.text.match(/\/signup#token=([\w-]+)$/m)?.[1] ?? 'none';
const join = (token: string, extra: object = {}) =>
  call('post', '/auth/register', null, { token, companyName: 'New Co', firstName: 'New', lastName: 'Owner', password: PASSWORD, ...extra });
/** Invites a new address and returns its request, email, and token. */
async function invited() {
  const email = uniqueEmail('invited');
  const { id } = (await call('post', '/company-requests', operator, { email }).expect(201)).body.data;
  return { id: id as string, email, token: tokenFor(email) };
}

beforeAll(async () => {
  operator = await registerCompany('runs-muster');
  owner = await registerCompany('ordinary');
  await setOperator(pool, operator.email.toUpperCase(), true);
});

beforeEach(async () => {
  await settleBackground();
  sentEmails.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('asking for access', () => {
  it('saves the form and tells the operator, without anything that was typed', async () => {
    const body = form({ phone: ' 503-555-0100 ', trade: 'Roofing', teamSize: '2-5', plan: 'pro', message: 'Hello there' });
    const res = await ask(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ sent: true });
    await settleBackground();
    expect(sentEmails.map(({ to }) => to)).toEqual([operator.email]);
    expect(JSON.stringify(sentEmails)).not.toMatch(/Zed|Quill|Roofing|555|Hello|asks\./);

    const { id } = await byEmail(body.email);
    expect(sentEmails[0]!.text).toContain(`/company-requests/${id}`);
    expect((await call('get', `/company-requests/${id}`, operator)).body.data).toEqual({
      ...body, id, phone: '503-555-0100', fromForm: true, status: 'new', hasLogin: false,
      invitedAt: null, inviteExpiresAt: null, createdAt: expect.any(String),
    });
  });

  it('needs only a name, a company name, and an email', async () => {
    expect((await ask(form())).status).toBe(201);
    expect((await ask(form({ phone: '', trade: '', teamSize: null, plan: null, message: '' }))).status).toBe(201);
    for (const missing of ['firstName', 'lastName', 'companyName', 'email']) {
      expect((await ask(form({ [missing]: ' ' }))).status).toBe(400);
    }
    for (const extra of [{ teamSize: '7' }, { plan: 'free' }, { status: 'invited' }, { message: 'x'.repeat(2001) }, { companyId: owner.companyId }]) {
      expect((await ask(form(extra))).status).toBe(400);
    }
  });

  it('answers the same for a repeated email, a login, and a program, and keeps the first request', async () => {
    const first = form();
    const fresh = await ask(first);
    const repeated = await ask({ ...first, email: first.email.toUpperCase(), companyName: 'Someone else' });
    const program = form({ website: 'https://spam.test' });
    const answers = [repeated, await ask(form({ email: owner.email })), await ask(program)];
    for (const { status, body } of answers) expect([status, body]).toEqual([fresh.status, fresh.body]);
    expect((await byEmail(first.email)).company_name).toBe('Quill Roofing');
    expect(await byEmail(program.email)).toBeUndefined();
    const { id } = (await pool.query('SELECT id FROM company_requests WHERE email = $1 AND from_form', [owner.email])).rows[0] ?? {};
    // The owner's own email is already on the invitation they joined with.
    expect(id).toBeUndefined();
  });

  it('shows the operator that an email already has a login, and does not invite it', async () => {
    const { companyId } = owner;
    const customer = await createUserAndLogin(companyId, 'customer');
    await ask(form({ email: customer.email })).expect(201);
    const { id } = await byEmail(customer.email);
    expect((await call('get', `/company-requests/${id}`, operator)).body.data.hasLogin).toBe(true);
    await settleBackground();
    sentEmails.length = 0;
    expect((await call('post', `/company-requests/${id}/invite`, operator)).status).toBe(409);
    expect(sentEmails).toEqual([]);
  });

  it('limits one address by the hour, and everyone together by the day', async () => {
    const small = createApp({ workRequestLimit: 1 });
    const send = (body: object) => request(small).post('/public/access-request').send(body);
    expect((await send({})).status).toBe(400);
    expect((await send(form())).status).toBe(201);
    expect((await send(form())).status).toBe(429);

    await settleBackground();
    const marker = `bulk-${randomUUID()}`;
    await pool.query(
      `INSERT INTO company_requests (from_form, first_name, last_name, company_name, email, notified_at)
       SELECT true, 'A', 'B', 'C', $1 || n || '@example.test', CASE WHEN n <= $3 THEN now() END FROM generate_series(1, $2) n`,
      [marker, MAX_FROM_FORM_PER_DAY, MAX_NOTICES_PER_DAY],
    );
    expect((await ask(form())).status).toBe(429);
    await pool.query(`UPDATE company_requests SET created_at = now() - interval '2 days' WHERE email LIKE $1 || '%'`, [marker]);
    sentEmails.length = 0;
    expect((await ask(form())).status).toBe(201);
    await settleBackground();
    // Saved, but the operator got enough emails today.
    expect(sentEmails).toEqual([]);
    await pool.query(`DELETE FROM company_requests WHERE email LIKE $1 || '%'`, [marker]);
  });
});

describe('inviting', () => {
  it('sends a link that sets up the company once, with the email it was sent to', async () => {
    const body = form();
    await ask(body);
    const { id } = await byEmail(body.email);
    const res = await call('post', `/company-requests/${id}/invite`, operator);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'invited', invitedAt: expect.any(String), inviteExpiresAt: expect.any(String) });
    const token = tokenFor(body.email);
    expect(token).toHaveLength(43);
    expect(sentEmails.find(({ to }) => to === body.email)!.text).not.toMatch(/Zed|Quill/);
    expect(JSON.stringify(res.body)).not.toContain(token);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|token/i);
    expect(JSON.stringify(await byEmail(body.email))).not.toContain(token);

    const opened = await call('post', '/public/invitation', null, { token });
    expect(opened.body.data).toEqual({ email: body.email, firstName: 'Zed', lastName: 'Quill', companyName: 'Quill Roofing' });

    const joined = await join(token);
    expect(joined.status).toBe(201);
    expect(joined.body.data.user).toMatchObject({ email: body.email, role: 'owner' });
    expect(joined.body.data.user).not.toHaveProperty('isOperator');
    await login(body.email);
    expect((await call('get', `/company-requests/${id}`, operator)).body.data).toMatchObject({ status: 'joined', hasLogin: true });
    expect((await byEmail(body.email)).company_id).toBe(joined.body.data.company.id);

    // Used up, and what has joined stays joined.
    expect((await join(token)).body.error.code).toBe('INVALID_INVITATION');
    expect((await call('post', '/public/invitation', null, { token })).status).toBe(400);
    expect((await call('post', `/company-requests/${id}/invite`, operator)).status).toBe(409);
    expect((await call('patch', `/company-requests/${id}`, operator, { status: 'new' })).status).toBe(409);
    // Deleting the request leaves the company.
    expect((await call('delete', `/company-requests/${id}`, operator)).status).toBe(200);
    await login(body.email);
  });

  it('invites an email that never asked, or the request there already is', async () => {
    const { id, email, token } = await invited();
    expect((await call('post', '/public/invitation', null, { token })).body.data).toEqual({ email, firstName: null, lastName: null, companyName: null });
    const again = await call('post', '/company-requests', operator, { email: ` ${email.toUpperCase()}` });
    expect(again.body.data).toMatchObject({ id, status: 'invited', fromForm: false });

    const before = await count('company_requests');
    expect((await call('post', '/company-requests', operator, { email: owner.email })).status).toBe(409);
    const customer = await createUserAndLogin(owner.companyId, 'customer');
    expect((await call('post', '/company-requests', operator, { email: customer.email })).status).toBe(409);
    expect((await call('post', '/company-requests', operator, { email: 'nope' })).status).toBe(400);
    expect(await count('company_requests')).toBe(before);
  });

  it('refuses links that are made up, replaced, cancelled, declined, deleted, or expired', async () => {
    const replaced = await invited();
    await call('post', `/company-requests/${replaced.id}/invite`, operator).expect(200);
    const cancelled = await invited();
    expect((await call('patch', `/company-requests/${cancelled.id}`, operator, { status: 'new' })).body.data).toMatchObject({ status: 'new', inviteExpiresAt: null });
    const declined = await invited();
    await call('patch', `/company-requests/${declined.id}`, operator, { status: 'declined' }).expect(200);
    const deleted = await invited();
    await call('delete', `/company-requests/${deleted.id}`, operator).expect(200);
    const expired = await invited();
    await pool.query('UPDATE company_requests SET invite_expires_at = now() WHERE id = $1', [expired.id]);

    const before = await count('companies');
    for (const token of ['made-up', replaced.token, cancelled.token, declined.token, deleted.token, expired.token]) {
      const res = await join(token);
      expect([res.status, res.body.error.code]).toEqual([400, 'INVALID_INVITATION']);
      expect((await call('post', '/public/invitation', null, { token })).body.error.code).toBe('INVALID_INVITATION');
    }
    expect(await count('companies')).toBe(before);
    // The newest link still works, and a declined request can be invited after all.
    expect((await join(tokenFor(replaced.email))).status).toBe(201);
    expect((await call('post', `/company-requests/${declined.id}/invite`, operator)).body.data.status).toBe('invited');
  });

  it('makes one company when a link is used twice at once', async () => {
    const { token } = await invited();
    const before = await count('companies');
    const answers = await Promise.all([join(token), join(token), join(token)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 400, 400]);
    expect(await count('companies')).toBe(before + 1);
  });

  it('changes nothing when the email cannot be sent', async () => {
    const { id, token } = await invited();
    const before = await count('company_requests');
    vi.spyOn(mailer, 'send').mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await call('post', '/company-requests', operator, { email: uniqueEmail('fails') })).body.error.code).toBe('EMAIL_FAILED');
    expect(await count('company_requests')).toBe(before);
    expect((await call('post', `/company-requests/${id}/invite`, operator)).status).toBe(502);
    // The link sent before still works.
    expect((await join(token)).status).toBe(201);
  });
});

describe('who sees the requests', () => {
  const endpoints = (id: string) =>
    [
      ['get', '/company-requests'],
      ['post', '/company-requests', { email: 'someone@example.test' }],
      ['get', `/company-requests/${id}`],
      ['patch', `/company-requests/${id}`, { status: 'declined' }],
      ['post', `/company-requests/${id}/invite`],
      ['delete', `/company-requests/${id}`],
    ] as const;

  it('looks like a page that does not exist to everyone but operators', async () => {
    const { id } = await invited();
    const before = await pool.query('SELECT * FROM company_requests WHERE id = $1', [id]);
    const nowhere = (await call('get', '/no-such-page', owner)).body;
    const others = [owner];
    for (const role of ['admin', 'employee', 'contractor', 'customer'] as const) {
      // Even in the operator's own company.
      others.push(await createUserAndLogin(operator.companyId, role));
    }
    for (const who of others) {
      for (const [method, path, body] of endpoints(id)) {
        const res = await call(method, path, who, body);
        expect([res.status, res.body]).toEqual([404, nowhere]);
      }
    }
    for (const [method, path, body] of endpoints(id)) expect((await call(method, path, null, body)).status).toBe(401);
    expect((await pool.query('SELECT * FROM company_requests WHERE id = $1', [id])).rows).toEqual(before.rows);
  });

  it('lists them newest first, by status', async () => {
    const { id } = await invited();
    const all = (await call('get', '/company-requests?pageSize=2', operator)).body.data;
    expect(all.items[0].id).toBe(id);
    expect(all.pagination.total).toBe(await count('company_requests'));
    const { items } = (await call('get', '/company-requests?status=invited&pageSize=100', operator)).body.data;
    expect(items.every((r: { status: string }) => r.status === 'invited')).toBe(true);
    expect((await call('get', '/company-requests?status=nope', operator)).status).toBe(400);
    expect((await call('get', `/company-requests/${randomUUID()}`, operator)).status).toBe(404);
    expect((await call('get', '/company-requests/nope', operator)).status).toBe(400);
    expect((await call('patch', `/company-requests/${id}`, operator, { status: 'joined' })).status).toBe(400);
  });

  it('tells only operators what they are, and does not open other companies to them', async () => {
    expect((await call('get', '/auth/me', operator)).body.data.user.isOperator).toBe(true);
    expect((await call('get', '/auth/me', owner)).body.data.user).not.toHaveProperty('isOperator');
    const customer = await createUserAndLogin(owner.companyId, 'customer');
    expect((await call('get', `/customers/${customer.profileId}`, operator)).status).toBe(404);
  });

  it('stops at once when the flag is taken away', async () => {
    const past = await registerCompany('past-operator');
    await setOperator(pool, past.email, true);
    expect((await call('get', '/company-requests', past)).status).toBe(200);
    await setOperator(pool, past.email, false);
    expect((await call('get', '/company-requests', past)).status).toBe(404);
  });

  it('can only be an owner', async () => {
    const admin = await createUserAndLogin(owner.companyId, 'admin');
    await expect(setOperator(pool, admin.email, true)).rejects.toThrow('Only the owner');
    await expect(setOperator(pool, 'nobody@example.test', true)).rejects.toThrow('No login');
    expect(await pgErrorCode(pool.query('UPDATE users SET is_operator = true WHERE id = $1', [admin.userId]))).toBe('23514');
  });
});

describe('the first company', () => {
  it('gets its link from the command, only while there are no companies', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM companies');
      const message = await setOperator(client, 'first@example.test', true);
      expect(message).toMatch(/\/signup#token=[\w-]{43}$/);
      await expect(setOperator(client, 'first@example.test', false)).rejects.toThrow('No login');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
