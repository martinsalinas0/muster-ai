import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { env } from '../src/config/env.ts';
import { createApp } from '../src/app.ts';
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
} from './setup/helpers.ts';

const count = async (sql: string, params: unknown[] = []) =>
  (await pool.query<{ n: number }>(sql, params)).rows[0]!.n;

describe('POST /auth/register', () => {
  it('creates a company and its owner and starts a session', async () => {
    const email = uniqueEmail('Reg');
    const res = await request(app)
      .post('/auth/register')
      .send({ companyName: 'Acme Plumbing', name: 'Ann Owner', email: `  ${email.toUpperCase()} `, password: PASSWORD });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const { user, company, accessToken, accessTokenExpiresIn } = res.body.data;
    expect(user).toEqual({ id: expect.any(String), companyId: company.id, email: email.toLowerCase(), name: 'Ann Owner', role: 'owner' });
    expect(company).toEqual({ id: expect.any(String), name: 'Acme Plumbing' });
    expect(accessToken).toEqual(expect.any(String));
    expect(accessTokenExpiresIn).toBe(env.accessTokenTtlSeconds);

    // Refresh token only travels in an httpOnly cookie, never the body.
    expect(JSON.stringify(res.body)).not.toMatch(/refreshToken|password/i);
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('muster_rt='))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/auth/);

    const stored = await pool.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    expect(stored.rows[0].password_hash).not.toBe(PASSWORD);
    const tokenRows = await pool.query('SELECT token_hash FROM refresh_tokens WHERE user_id = $1', [user.id]);
    expect(tokenRows.rows[0].token_hash).not.toBe(refreshCookieOf(res));
  });

  it('rejects a duplicate email (any case) and leaves no orphan company', async () => {
    const first = await registerCompany('dup');
    const companiesBefore = await count('SELECT count(*)::int AS n FROM companies');
    const res = await request(app)
      .post('/auth/register')
      .send({ companyName: 'Other', name: 'Other', email: first.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ success: false, error: { code: 'CONFLICT', message: 'Email is already registered' } });
    expect(await count('SELECT count(*)::int AS n FROM companies')).toBe(companiesBefore);
  });

  it.each([
    ['missing fields', {}],
    ['invalid email', { companyName: 'A', name: 'B', email: 'nope', password: PASSWORD }],
    ['short password', { companyName: 'A', name: 'B', email: 'a@b.test', password: 'short' }],
    ['password over 72 bytes', { companyName: 'A', name: 'B', email: 'a@b.test', password: 'x'.repeat(73) }],
    ['blank company name', { companyName: '   ', name: 'B', email: 'a@b.test', password: PASSWORD }],
    ['client-supplied companyId', { companyName: 'A', name: 'B', email: 'a@b.test', password: PASSWORD, companyId: '00000000-0000-4000-8000-000000000000' }],
    ['client-supplied role', { companyName: 'A', name: 'B', email: 'a@b.test', password: PASSWORD, role: 'owner' }],
  ])('rejects %s with a validation error', async (_label, body) => {
    const res = await request(app).post('/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });
});

describe('POST /auth/login', () => {
  it('logs in with a case-insensitive email', async () => {
    const owner = await registerCompany('login');
    const res = await request(app).post('/auth/login').send({ email: owner.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(owner.userId);
    expect(res.body.data.company.id).toBe(owner.companyId);
    expect(refreshCookieOf(res)).toBeTruthy();
  });

  it('returns the same 401 for a wrong password and an unknown email', async () => {
    const owner = await registerCompany('login2');
    const wrong = await request(app).post('/auth/login').send({ email: owner.email, password: 'wrong-password' });
    const unknown = await request(app).post('/auth/login').send({ email: 'nobody@example.test', password: PASSWORD });
    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } });
      expect(refreshCookieOf(res)).toBeUndefined();
    }
  });

  it('validates input', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /auth/me and access tokens', () => {
  it('returns the user, company, and no profile for an owner', async () => {
    const owner = await registerCompany('me');
    const res = await request(app).get('/auth/me').set(bearer(owner));
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ id: owner.userId, role: 'owner', companyId: owner.companyId });
    expect(res.body.data.company.id).toBe(owner.companyId);
    expect(res.body.data.profile).toBeNull();
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  it.each(['employee', 'contractor', 'customer'] as const)('returns the linked %s profile', async (role) => {
    const owner = await registerCompany(`me-${role}`);
    const s = await createUserAndLogin(owner.companyId, role);
    const res = await request(app).get('/auth/me').set(bearer(s));
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe(role);
    expect(res.body.data.profile).toMatchObject({ type: role, id: s.profileId });
  });

  it('requires a bearer token', async () => {
    const res = await request(app).get('/auth/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    expect((await request(app).get('/auth/me').set('Authorization', 'Basic abc')).status).toBe(401);
  });

  it('rejects malformed, tampered, wrongly signed, and unsigned tokens', async () => {
    const owner = await registerCompany('tamper');
    const [h, p, sig] = owner.accessToken.split('.');
    const payload = JSON.parse(Buffer.from(p!, 'base64url').toString());
    const forgedPayload = Buffer.from(JSON.stringify({ ...payload, cid: '00000000-0000-4000-8000-000000000000' })).toString('base64url');
    const bad = [
      'not-a-jwt',
      `${h}.${forgedPayload}.${sig}`,
      jwt.sign({ cid: owner.companyId, role: 'owner' }, 'some-other-secret-that-is-long-enough!!', { subject: owner.userId, issuer: 'muster-api' }),
      jwt.sign({ cid: owner.companyId, role: 'owner', sub: owner.userId, iss: 'muster-api' }, null, { algorithm: 'none' }),
      jwt.sign({ cid: owner.companyId, role: 'owner' }, env.jwtAccessSecret, { subject: owner.userId, issuer: 'someone-else' }),
      jwt.sign({ cid: owner.companyId, role: 'superadmin' }, env.jwtAccessSecret, { subject: owner.userId, issuer: 'muster-api' }),
    ];
    for (const token of bad) {
      const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);
      expect(res.status, token).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('reports an expired access token with TOKEN_EXPIRED', async () => {
    const owner = await registerCompany('expired');
    const token = jwt.sign({ cid: owner.companyId, role: 'owner' }, env.jwtAccessSecret, {
      subject: owner.userId,
      issuer: 'muster-api',
      expiresIn: -10,
    });
    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('rejects a valid token for a user that no longer exists', async () => {
    const owner = await registerCompany('deleted');
    const s = await createUserAndLogin(owner.companyId, 'customer');
    await pool.query('DELETE FROM users WHERE id = $1', [s.userId]);
    expect((await request(app).get('/auth/me').set(bearer(s))).status).toBe(401);
  });
});

describe('POST /auth/refresh', () => {
  it('requires the refresh cookie', async () => {
    const res = await request(app).post('/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Refresh token missing');
  });

  it('rejects an unknown refresh token and clears the cookie', async () => {
    const res = await request(app).post('/auth/refresh').set(withRefresh('garbage-token'));
    expect(res.status).toBe(401);
    const cleared = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('muster_rt='))!;
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('rotates the refresh token and issues a working access token', async () => {
    const owner = await registerCompany('rotate');
    const res = await request(app).post('/auth/refresh').set(withRefresh(owner.refreshToken));
    expect(res.status).toBe(200);
    const next = refreshCookieOf(res)!;
    expect(next).toBeTruthy();
    expect(next).not.toBe(owner.refreshToken);
    expect(res.body.data.user.id).toBe(owner.userId);

    const me = await request(app).get('/auth/me').set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(me.status).toBe(200);

    // The new token is in the same family and the old one points to it.
    const rows = (
      await pool.query('SELECT id, family_id, revoked_at, replaced_by FROM refresh_tokens WHERE user_id = $1 ORDER BY created_at', [owner.userId])
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0].revoked_at).not.toBeNull();
    expect(rows[0].replaced_by).toBe(rows[1].id);
    expect(rows[1].family_id).toBe(rows[0].family_id);
    expect(rows[1].revoked_at).toBeNull();

    // The rotated token keeps working in a chain.
    const again = await request(app).post('/auth/refresh').set(withRefresh(next));
    expect(again.status).toBe(200);
  });

  it("reusing an old refresh token revokes all of that user's sessions", async () => {
    const owner = await registerCompany('reuse');
    const otherDevice = await login(owner.email);

    const rotated = await request(app).post('/auth/refresh').set(withRefresh(owner.refreshToken));
    const current = refreshCookieOf(rotated)!;

    const replay = await request(app).post('/auth/refresh').set(withRefresh(owner.refreshToken));
    expect(replay.status).toBe(401);
    expect(replay.body.error.message).toMatch(/reuse detected/);

    // Both the rotated token and the other device's session are now dead.
    expect((await request(app).post('/auth/refresh').set(withRefresh(current))).status).toBe(401);
    expect((await request(app).post('/auth/refresh').set(withRefresh(otherDevice.refreshToken))).status).toBe(401);
    expect(
      await count('SELECT count(*)::int AS n FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL', [owner.userId]),
    ).toBe(0);
  });

  it("reuse by one user does not touch another user's sessions", async () => {
    const a = await registerCompany('reuse-a');
    const b = await registerCompany('reuse-b');
    await request(app).post('/auth/refresh').set(withRefresh(a.refreshToken));
    await request(app).post('/auth/refresh').set(withRefresh(a.refreshToken));
    expect((await request(app).post('/auth/refresh').set(withRefresh(b.refreshToken))).status).toBe(200);
  });

  it('rejects an expired refresh token', async () => {
    const owner = await registerCompany('rt-expired');
    await pool.query(`UPDATE refresh_tokens SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [owner.userId]);
    const res = await request(app).post('/auth/refresh').set(withRefresh(owner.refreshToken));
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid refresh token');
  });
});

describe('POST /auth/logout', () => {
  it('revokes the refresh token and clears the cookie', async () => {
    const owner = await registerCompany('logout');
    const res = await request(app).post('/auth/logout').set(withRefresh(owner.refreshToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { loggedOut: true } });
    const cleared = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('muster_rt='))!;
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await request(app).post('/auth/refresh').set(withRefresh(owner.refreshToken))).status).toBe(401);
  });

  it('succeeds without a cookie', async () => {
    const res = await request(app).post('/auth/logout');
    expect(res.status).toBe(200);
  });
});

describe('auth rate limiting', () => {
  it('limits auth requests per IP and answers in the error envelope', async () => {
    const limited = createApp({ authRateLimit: { limit: 3, windowMs: 60_000 } });
    const body = { email: 'nobody@example.test', password: 'whatever-password' };
    for (let i = 0; i < 3; i++) {
      expect((await request(limited).post('/auth/login').send(body)).status).toBe(401);
    }
    const res = await request(limited).post('/auth/login').send(body);
    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' },
    });
  });

  it('does not rate limit GET /auth/me', async () => {
    const limited = createApp({ authRateLimit: { limit: 1, windowMs: 60_000 } });
    const owner = await registerCompany('nolimit');
    for (let i = 0; i < 3; i++) {
      expect((await request(limited).get('/auth/me').set(bearer(owner))).status).toBe(200);
    }
  });
});
