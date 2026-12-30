import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Role } from '../src/auth/roles.ts';
import { pool } from '../src/db/pool.ts';
import { settleBackground } from '../src/lib/background.ts';
import { mailer, sentEmails } from '../src/lib/email.ts';
import {
  PASSWORD,
  app,
  bearer,
  createUserAndLogin,
  login,
  refreshCookieOf,
  registerCompany,
  uniqueEmail,
  withRefresh,
  type Session,
} from './setup/helpers.ts';

const NEW_PASSWORD = 'a-brand-new-password';
const MISSING = '00000000-0000-4000-8000-000000000000';
const MANAGED: Role[] = ['employee', 'contractor', 'customer'];

let ownerA: Session;
let ownerB: Session;

beforeAll(async () => {
  ownerA = await registerCompany('login-a');
  ownerB = await registerCompany('login-b');
});

afterEach(() => {
  vi.restoreAllMocks();
});

const post = (path: string, body: Record<string, unknown>) => request(app).post(path).send(body);
const tryLogin = async (email: string, password: string) => (await post('/auth/login', { email, password })).status;
const tryRefresh = async (token: string) => (await request(app).post('/auth/refresh').set(withRefresh(token))).status;

const emailsTo = async (to: string) => {
  await settleBackground();
  return sentEmails.filter((m) => m.to === to);
};

/** The token in the newest reset email to this address. */
const latestToken = async (to: string) => {
  const links = (await emailsTo(to)).filter((m) => m.subject.startsWith('Reset'));
  return links.at(-1)?.text.match(/http:\/\/localhost:3000\/reset-password#token=(\S+)/)?.[1];
};

const forgot = async (email: string) => {
  const res = await post('/auth/forgot-password', { email });
  await settleBackground();
  return res;
};

const INVALID_TOKEN = {
  success: false,
  error: { code: 'INVALID_RESET_TOKEN', message: 'This reset link is invalid or has expired' },
};

describe('forgotten passwords', () => {
  it('resets the password with an emailed link, once, and ends old sessions', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'customer');
    expect((await forgot(user.email.toUpperCase())).status).toBe(200);
    const token = (await latestToken(user.email))!;
    expect(token).toBeTruthy();
    const stored = await pool.query('SELECT token_hash FROM password_reset_tokens WHERE user_id = $1', [user.userId]);
    expect(stored.rows[0].token_hash).not.toBe(token);

    const weak = await post('/auth/reset-password', { token, password: 'short' });
    expect(weak.status).toBe(400);
    const res = await post('/auth/reset-password', { token, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { passwordChanged: true } });
    expect(res.headers['set-cookie']).toBeUndefined();

    expect(await tryLogin(user.email, PASSWORD)).toBe(401);
    expect(await tryRefresh(user.refreshToken)).toBe(401);
    const fresh = await login(user.email, NEW_PASSWORD);
    // An old device trying its dead session must not end the new one.
    expect(await tryRefresh(user.refreshToken)).toBe(401);
    expect(await tryRefresh(fresh.refreshToken)).toBe(200);

    const again = await post('/auth/reset-password', { token, password: 'yet-another-password' });
    expect(again.status).toBe(400);
    expect(again.body).toEqual(INVALID_TOKEN);
    expect((await emailsTo(user.email)).at(-1)!.subject).toBe('Your Muster password was changed');
  });

  it('gives the same answer for known, unknown, and deactivated emails', async () => {
    const known = await createUserAndLogin(ownerA.companyId, 'employee');
    const off = await createUserAndLogin(ownerA.companyId, 'employee');
    await request(app).patch(`/employees/${off.profileId}`).set(bearer(ownerA)).send({ isActive: false });
    const unknown = uniqueEmail('nobody');
    const answers = [await forgot(known.email), await forgot(off.email), await forgot(unknown)];
    for (const res of answers) {
      expect(res.status).toBe(200);
      expect(res.body).toEqual(answers[0]!.body);
    }
    expect(await emailsTo(known.email)).toHaveLength(1);
    expect(await emailsTo(off.email)).toHaveLength(0);
    expect(await emailsTo(unknown)).toHaveLength(0);
    expect((await post('/auth/forgot-password', { email: 'nope' })).status).toBe(400);
  });

  it('keeps only the newest link valid and sends at most 3 an hour', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'contractor');
    await forgot(user.email);
    const first = (await latestToken(user.email))!;
    for (let i = 0; i < 4; i++) expect((await forgot(user.email)).status).toBe(200);
    expect(await emailsTo(user.email)).toHaveLength(3);
    expect((await post('/auth/reset-password', { token: first, password: NEW_PASSWORD })).body).toEqual(INVALID_TOKEN);
    const newest = (await latestToken(user.email))!;
    expect((await post('/auth/reset-password', { token: newest, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('rejects expired and invented tokens', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'customer');
    await forgot(user.email);
    const token = (await latestToken(user.email))!;
    await pool.query("UPDATE password_reset_tokens SET expires_at = now() - interval '1 second' WHERE user_id = $1", [
      user.userId,
    ]);
    for (const bad of [token, 'invented']) {
      const res = await post('/auth/reset-password', { token: bad, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual(INVALID_TOKEN);
    }
    expect(await tryLogin(user.email, PASSWORD)).toBe(200);
  });

  it('lets only one of two simultaneous uses win', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'customer');
    await forgot(user.email);
    const token = (await latestToken(user.email))!;
    const passwords = ['first-password', 'second-password'];
    const results = await Promise.all(passwords.map((password) => post('/auth/reset-password', { token, password })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const winner = results.findIndex((r) => r.status === 200);
    expect(await tryLogin(user.email, passwords[winner]!)).toBe(200);
    expect(await tryLogin(user.email, passwords[1 - winner]!)).toBe(401);
  });

  it('does not reactivate a deactivated person', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'employee');
    await forgot(user.email);
    const token = (await latestToken(user.email))!;
    await request(app).patch(`/employees/${user.profileId}`).set(bearer(ownerA)).send({ isActive: false });
    expect((await post('/auth/reset-password', { token, password: NEW_PASSWORD })).status).toBe(200);
    const res = await post('/auth/login', { email: user.email, password: NEW_PASSWORD });
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });
});

describe('changing your own login', () => {
  it('changes the password, keeps this device signed in, and ends other sessions', async () => {
    const owner = await registerCompany('self-pw');
    const other = await login(owner.email);
    await forgot(owner.email);
    const resetToken = (await latestToken(owner.email))!;

    const wrong = await request(app)
      .post('/auth/change-password')
      .set(bearer(owner))
      .send({ currentPassword: 'not-it-at-all', newPassword: NEW_PASSWORD });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toEqual({ code: 'INVALID_PASSWORD', message: 'Current password is incorrect' });

    const res = await request(app)
      .post('/auth/change-password')
      .set(bearer(owner))
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(owner.email);
    expect(JSON.stringify(res.body)).not.toMatch(/refreshToken|hash/i);

    expect(await tryRefresh(other.refreshToken)).toBe(401);
    expect(await tryRefresh(refreshCookieOf(res)!)).toBe(200);
    expect(await tryLogin(owner.email, PASSWORD)).toBe(401);
    expect(await tryLogin(owner.email, NEW_PASSWORD)).toBe(200);
    // The unused reset link died with the change.
    expect((await post('/auth/reset-password', { token: resetToken, password: PASSWORD })).status).toBe(400);
    expect((await emailsTo(owner.email)).at(-1)!.subject).toBe('Your Muster password was changed');
  });

  /** Asks for a new login email. */
  const change = (who: Session, email: string, currentPassword = PASSWORD) =>
    request(app).post('/auth/change-email').set(bearer(who)).send({ email, currentPassword });
  const confirm = (token: unknown, password = PASSWORD) => post('/auth/confirm-email', { token, password });
  const confirmToken = async (to: string) =>
    (await emailsTo(to)).at(-1)?.text.match(/http:\/\/localhost:3000\/confirm-email#token=(\S+)/)?.[1];

  it('changes the login email once the new address is confirmed, and tells the old one', async () => {
    const owner = await registerCompany('self-email');
    const email = uniqueEmail('moved');
    expect((await change(owner, email, 'wrong-password')).body.error.code).toBe('INVALID_PASSWORD');
    expect((await change(owner, owner.email)).status).toBe(400);
    expect((await change(owner, ownerB.email.toUpperCase())).status).toBe(409);
    expect(await emailsTo(email)).toHaveLength(0);

    const res = await change(owner, email);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { linkSent: true } });
    expect(res.headers['set-cookie']).toBeUndefined();
    const token = (await confirmToken(email))!;
    expect(token).toBeTruthy();
    const stored = await pool.query('SELECT token_hash FROM email_changes WHERE user_id = $1', [owner.userId]);
    expect(stored.rows[0].token_hash).not.toBe(token);
    // Nothing has changed yet, and the link alone is not enough.
    expect(await tryLogin(email, PASSWORD)).toBe(401);
    expect(await tryLogin(owner.email, PASSWORD)).toBe(200);
    expect((await confirm(token, 'wrong-password')).body.error.code).toBe('INVALID_PASSWORD');

    const done = await confirm(token);
    expect(done.status).toBe(200);
    expect(done.body).toEqual({ success: true, data: { emailChanged: true } });
    expect(done.headers['set-cookie']).toBeUndefined();
    expect(await tryRefresh(owner.refreshToken)).toBe(401);
    expect(await tryLogin(owner.email, PASSWORD)).toBe(401);
    expect(await tryLogin(email, PASSWORD)).toBe(200);
    expect((await emailsTo(owner.email)).at(-1)!.subject).toBe('Your Muster login email was changed');
    expect((await confirm(token)).body.error.code).toBe('INVALID_EMAIL_LINK');
  });

  it('refuses links that are invented, expired, replaced, or cancelled', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'customer');
    const [one, two, three] = [uniqueEmail('one'), uniqueEmail('two'), uniqueEmail('three')];
    const refused = async (token: unknown, password = PASSWORD) =>
      expect((await confirm(token, password)).body.error.code).toBe('INVALID_EMAIL_LINK');
    await refused('invented');
    await change(user, one);
    await change(user, two);
    await refused(await confirmToken(one));
    await pool.query("UPDATE email_changes SET expires_at = now() - interval '1 second' WHERE user_id = $1", [user.userId]);
    await refused(await confirmToken(two));
    await change(user, three);
    // A new password cancels it, and a fourth link within the hour is too many.
    await request(app).post('/auth/change-password').set(bearer(user)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    await refused(await confirmToken(three), NEW_PASSWORD);
    expect((await change(user, uniqueEmail('four'), NEW_PASSWORD)).status).toBe(429);
    expect(await tryLogin(user.email, NEW_PASSWORD)).toBe(200);
    expect((await post('/auth/confirm-email', { token: 'x', password: 'y', company_id: MISSING })).status).toBe(400);
  });

  it('checks again when the link is used', async () => {
    const [first, second] = [await registerCompany('same-a'), await registerCompany('same-b')];
    const email = uniqueEmail('wanted');
    await change(first, email);
    const token = await confirmToken(email);
    await change(second, email);
    expect((await confirm(await confirmToken(email))).status).toBe(200);
    expect((await confirm(token)).status).toBe(409);
    expect(await tryLogin(first.email, PASSWORD)).toBe(200);

    const off = await createUserAndLogin(ownerA.companyId, 'employee');
    const next = uniqueEmail('off');
    await change(off, next);
    await request(app).patch(`/employees/${off.profileId}`).set(bearer(ownerA)).send({ isActive: false });
    expect((await confirm(await confirmToken(next))).body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('reports a link that could not be sent, and does not count it', async () => {
    const owner = await registerCompany('no-mail');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('down'));
    expect((await change(owner, uniqueEmail('lost'))).body.error.code).toBe('EMAIL_FAILED');
    expect((await pool.query('SELECT 1 FROM email_changes WHERE user_id = $1', [owner.userId])).rowCount).toBe(0);
    expect(await tryLogin(owner.email, PASSWORD)).toBe(200);
  });

  it('works for every role, requires a session, and refuses a deactivated person', async () => {
    const body = { currentPassword: PASSWORD, newPassword: NEW_PASSWORD };
    for (const role of MANAGED) {
      const user = await createUserAndLogin(ownerA.companyId, role);
      expect((await request(app).post('/auth/change-password').set(bearer(user)).send(body)).status, role).toBe(200);
    }
    expect((await post('/auth/change-password', body)).status).toBe(401);
    expect((await post('/auth/change-email', { currentPassword: PASSWORD, email: 'a@b.test' })).status).toBe(401);

    // Their access token still works for a few minutes, but must not buy a new session.
    const off = await createUserAndLogin(ownerA.companyId, 'employee');
    await request(app).patch(`/employees/${off.profileId}`).set(bearer(ownerA)).send({ isActive: false });
    const res = await request(app).post('/auth/change-password').set(bearer(off)).send(body);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('leaves no old session alive when a refresh races with a password change', async () => {
    const owner = await registerCompany('race');
    const [refreshed, changed] = await Promise.all([
      request(app).post('/auth/refresh').set(withRefresh(owner.refreshToken)),
      request(app)
        .post('/auth/change-password')
        .set(bearer(owner))
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }),
    ]);
    expect(changed.status).toBe(200);
    if (refreshed.status === 200) expect(await tryRefresh(refreshCookieOf(refreshed)!)).toBe(401);
    expect(await tryRefresh(refreshCookieOf(changed)!)).toBe(200);
  });
});

const sendLink = (s: Session, id: string) => request(app).post(`/users/${id}/reset-link`).set(bearer(s));
const setEmail = (s: Session, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/users/${id}/email`).set(bearer(s)).send(body);
const setPassword = (s: Session, id: string, body: Record<string, unknown>) =>
  request(app).put(`/users/${id}/password`).set(bearer(s)).send(body);

describe('owner managing logins', () => {
  it.each(MANAGED)('sends a link, sets a password, and corrects the email of a %s', async (role) => {
    const user = await createUserAndLogin(ownerA.companyId, role);
    const link = await sendLink(ownerA, user.userId);
    expect(link.body).toEqual({ success: true, data: { id: user.userId, resetLinkSent: true } });
    const token = (await latestToken(user.email))!;
    expect(token).toBeTruthy();

    const pw = await setPassword(ownerA, user.userId, { password: NEW_PASSWORD });
    expect(pw.body).toEqual({ success: true, data: { id: user.userId, passwordChanged: true } });
    expect(await tryRefresh(user.refreshToken)).toBe(401);
    expect(await tryLogin(user.email, PASSWORD)).toBe(401);
    expect((await post('/auth/reset-password', { token, password: PASSWORD })).status).toBe(400);
    expect((await emailsTo(user.email)).at(-1)!.text).toMatch(/owner set a new password/);

    const session = await login(user.email, NEW_PASSWORD);
    const email = uniqueEmail('fixed');
    const changed = await setEmail(ownerA, user.userId, { email });
    expect(changed.body).toEqual({ success: true, data: { id: user.userId, email } });
    expect(await tryRefresh(session.refreshToken)).toBe(401);
    expect(await tryLogin(user.email, NEW_PASSWORD)).toBe(401);
    expect(await tryLogin(email, NEW_PASSWORD)).toBe(200);
    expect((await emailsTo(user.email)).at(-1)!.subject).toBe('Your Muster login email was changed');
  });

  it('changes nothing when the email is the same, and refuses one that is taken', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'employee');
    expect((await setEmail(ownerA, user.userId, { email: ownerB.email })).status).toBe(409);
    expect((await setEmail(ownerA, user.userId, { email: user.email })).status).toBe(200);
    expect(await tryRefresh(user.refreshToken)).toBe(200);
    expect(await emailsTo(user.email)).toHaveLength(0);
  });

  it('refuses a link for a deactivated person or beyond the hourly limit', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'contractor');
    for (let i = 0; i < 3; i++) expect((await sendLink(ownerA, user.userId)).status).toBe(200);
    const limited = await sendLink(ownerA, user.userId);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    await request(app).patch(`/contractors/${user.profileId}`).set(bearer(ownerA)).send({ isActive: false });
    expect((await sendLink(ownerA, user.userId)).status).toBe(409);
  });

  it('reports a failed email, and does not count it towards the limit', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'customer');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.spyOn(mailer, 'send').mockRejectedValue(new Error('down'));
    for (let i = 0; i < 4; i++) {
      const res = await sendLink(ownerA, user.userId);
      expect(res.status).toBe(502);
      expect(res.body.error).toEqual({ code: 'EMAIL_FAILED', message: 'The email could not be sent' });
    }
    // A failed notice does not undo the change it is about.
    expect((await setPassword(ownerA, user.userId, { password: NEW_PASSWORD })).status).toBe(200);
    await settleBackground();
    expect(await tryLogin(user.email, NEW_PASSWORD)).toBe(200);
    send.mockRestore();
    expect((await sendLink(ownerA, user.userId)).status).toBe(200);
  });

  it("cannot touch an owner's login, including their own", async () => {
    const second = await createUserAndLogin(ownerA.companyId, 'owner');
    for (const id of [ownerA.userId, second.userId]) {
      expect((await sendLink(ownerA, id)).status).toBe(403);
      expect((await setEmail(ownerA, id, { email: uniqueEmail('x') })).status).toBe(403);
      expect((await setPassword(ownerA, id, { password: NEW_PASSWORD })).status).toBe(403);
    }
    expect(await tryLogin(ownerA.email, PASSWORD)).toBe(200);
  });

  it('is only for owners', async () => {
    const target = await createUserAndLogin(ownerA.companyId, 'customer');
    for (const role of MANAGED) {
      const s = await createUserAndLogin(ownerA.companyId, role);
      expect((await sendLink(s, target.userId)).status, role).toBe(403);
      expect((await setEmail(s, target.userId, { email: uniqueEmail('x') })).status, role).toBe(403);
      expect((await setPassword(s, target.userId, { password: NEW_PASSWORD })).status, role).toBe(403);
    }
    expect((await request(app).post(`/users/${target.userId}/reset-link`)).status).toBe(401);
  });

  it("cannot reach another company's logins, not even to learn that they exist", async () => {
    const target = await createUserAndLogin(ownerA.companyId, 'employee');
    const expected = { success: false, error: { code: 'NOT_FOUND', message: 'User not found' } };
    for (const id of [target.userId, ownerA.userId, MISSING]) {
      const results = [
        await sendLink(ownerB, id),
        await setEmail(ownerB, id, { email: uniqueEmail('x') }),
        await setPassword(ownerB, id, { password: NEW_PASSWORD }),
      ];
      for (const res of results) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual(expected);
      }
    }
    expect(await tryRefresh(target.refreshToken)).toBe(200);
    expect(await tryLogin(target.email, PASSWORD)).toBe(200);
    expect(await emailsTo(target.email)).toHaveLength(0);
  });

  it('validates input', async () => {
    const user = await createUserAndLogin(ownerA.companyId, 'customer');
    expect((await sendLink(ownerA, 'nope')).status).toBe(400);
    expect((await setEmail(ownerA, user.userId, { email: 'nope' })).status).toBe(400);
    expect((await setPassword(ownerA, user.userId, { password: 'short' })).status).toBe(400);
    expect((await setPassword(ownerA, user.userId, { password: NEW_PASSWORD, companyId: MISSING })).status).toBe(400);
  });
});

describe('giving a login to someone who has none', () => {
  const KINDS = [
    ['customers', 'customer'],
    ['contractors', 'contractor'],
  ] as const;

  const createPerson = async (owner: Session, kind: string) => {
    const res = await request(app)
      .post(`/${kind}`)
      .set(bearer(owner))
      .send({ firstName: 'No', lastName: 'Login', email: uniqueEmail('contact') });
    expect(res.status).toBe(201);
    return res.body.data as { id: string; email: string };
  };
  const give = (session: Session, kind: string, id: string, body: Record<string, unknown>) =>
    request(app).post(`/${kind}/${id}/login`).set(bearer(session)).send(body);
  const countUsers = async (email: string) =>
    (await pool.query('SELECT 1 FROM users WHERE email = $1', [email])).rowCount;

  it.each(KINDS)('works once for %s, who can then log in and see their own record', async (kind, role) => {
    const person = await createPerson(ownerA, kind);
    const email = uniqueEmail('given');
    const res = await give(ownerA, kind, person.id, { email, password: NEW_PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: person.id, email: person.email, userId: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toContain('password');

    const session = await login(email, NEW_PASSWORD);
    const me = await request(app).get('/auth/me').set(bearer(session));
    expect(me.body.data.user).toMatchObject({ role, firstName: 'No', lastName: 'Login', name: 'No Login', companyId: ownerA.companyId });
    expect((await request(app).get(`/${kind}/${person.id}`).set(bearer(session))).status).toBe(200);

    const second = uniqueEmail('second');
    const again = await give(ownerA, kind, person.id, { email: second, password: NEW_PASSWORD });
    expect(again.status).toBe(409);
    expect(await countUsers(second)).toBe(0);
  });

  it('gives only one login when asked twice at once', async () => {
    const person = await createPerson(ownerA, 'customers');
    const emails = [uniqueEmail('race'), uniqueEmail('race')];
    const results = await Promise.all(
      emails.map((email) => give(ownerA, 'customers', person.id, { email, password: NEW_PASSWORD })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await countUsers(emails[0]!))! + (await countUsers(emails[1]!))!).toBe(1);
  });

  it('refuses a taken email, a deactivated contractor, and bad input', async () => {
    const person = await createPerson(ownerA, 'contractors');
    const taken = await give(ownerA, 'contractors', person.id, { email: ownerB.email, password: NEW_PASSWORD });
    expect(taken.status).toBe(409);
    for (const body of [
      { email: 'nope', password: NEW_PASSWORD },
      { email: uniqueEmail('x'), password: 'short' },
      { email: uniqueEmail('x'), password: NEW_PASSWORD, role: 'owner' },
      { email: uniqueEmail('x'), password: NEW_PASSWORD, company_id: ownerB.companyId },
    ]) {
      expect((await give(ownerA, 'contractors', person.id, body)).status).toBe(400);
    }
    await request(app).patch(`/contractors/${person.id}`).set(bearer(ownerA)).send({ isActive: false });
    const off = await give(ownerA, 'contractors', person.id, { email: uniqueEmail('x'), password: NEW_PASSWORD });
    expect(off.status).toBe(409);
  });

  it.each(KINDS)('is only for owners, and never reaches another company (%s)', async (kind) => {
    const body = () => ({ email: uniqueEmail('x'), password: NEW_PASSWORD });
    const person = await createPerson(ownerA, kind);
    for (const role of MANAGED) {
      const session = await createUserAndLogin(ownerA.companyId, role);
      expect((await give(session, kind, person.id, body())).status).toBe(403);
    }
    const foreign = await give(ownerB, kind, person.id, body());
    const missing = await give(ownerB, kind, MISSING, body());
    expect(foreign.status).toBe(404);
    expect(foreign.body).toEqual(missing.body);
    const after = await request(app).get(`/${kind}/${person.id}`).set(bearer(ownerA));
    expect(after.body.data.userId).toBeNull();
  });
});

describe('reading a login', () => {
  const read = (session: Session, id: string) => request(app).get(`/users/${id}`).set(bearer(session));

  it('shows an owner the login email of their people, and nothing secret', async () => {
    for (const role of MANAGED) {
      const user = await createUserAndLogin(ownerA.companyId, role);
      const res = await read(ownerA, user.userId);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ id: user.userId, email: user.email, role });
      expect((await read(user, user.userId)).status).toBe(403);
      const foreign = await read(ownerB, user.userId);
      expect(foreign.status).toBe(404);
      expect(foreign.body).toEqual((await read(ownerB, MISSING)).body);
    }
    expect((await read(ownerA, ownerA.userId)).status).toBe(403);
    expect((await read(ownerA, 'nope')).status).toBe(400);
  });
});

describe('renaming a person', () => {
  it.each([
    ['employee', '/employees'],
    ['contractor', '/contractors'],
    ['customer', '/customers'],
  ] as const)('also renames the login of a %s', async (role, path) => {
    const user = await createUserAndLogin(ownerA.companyId, role);
    const res = await request(app).patch(`${path}/${user.profileId}`).set(bearer(ownerA)).send({ firstName: 'New', lastName: 'Name' });
    expect(res.status).toBe(200);
    const me = await request(app).get('/auth/me').set(bearer(user));
    expect(me.body.data.user).toMatchObject({ firstName: 'New', lastName: 'Name', name: 'New Name' });
    expect(me.body.data.profile).toMatchObject({ firstName: 'New', lastName: 'Name', name: 'New Name' });
  });
});

describe('assigning deactivated people to jobs', () => {
  it('refuses new assignments but keeps existing ones', async () => {
    const employee = await createUserAndLogin(ownerA.companyId, 'employee');
    const contractor = await createUserAndLogin(ownerA.companyId, 'contractor');
    const customer = await createUserAndLogin(ownerA.companyId, 'customer');
    const createJob = (body: Record<string, unknown>) =>
      request(app)
        .post('/jobs')
        .set(bearer(ownerA))
        .send({ customerId: customer.profileId, title: 'Job', ...body });
    const both = { contractorId: contractor.profileId, assignedEmployeeId: employee.profileId };
    const assigned = (await createJob(both)).body.data;
    const open = (await createJob({})).body.data;
    await request(app).patch(`/employees/${employee.profileId}`).set(bearer(ownerA)).send({ isActive: false });
    await request(app).patch(`/contractors/${contractor.profileId}`).set(bearer(ownerA)).send({ isActive: false });

    for (const [field, id] of Object.entries(both)) {
      expect((await createJob({ [field]: id })).status, field).toBe(409);
      const patch = await request(app).patch(`/jobs/${open.id}`).set(bearer(ownerA)).send({ [field]: id });
      expect(patch.status, field).toBe(409);
      expect(patch.body.error.message).toMatch(/has been deactivated/);
    }
    // Saving a job that already has them, unchanged, still works.
    const kept = await request(app).patch(`/jobs/${assigned.id}`).set(bearer(ownerA)).send({ title: 'Edited', ...both });
    expect(kept.status).toBe(200);
    expect(kept.body.data).toMatchObject({ title: 'Edited', ...both });
  });
});
