import request from 'supertest';
import type { Express } from 'express';
import { pool } from '../../src/db/pool.ts';
import { hashPassword } from '../../src/lib/passwords.ts';
import type { Role } from '../../src/auth/roles.ts';
import { createApp } from '../../src/app.ts';

export const PASSWORD = 'correct-horse-battery';

export const app: Express = createApp();

let counter = 0;
export const uniqueEmail = (label: string) => `${label}.${Date.now()}.${++counter}@example.test`;

/** Extracts the muster_rt refresh token from a response's Set-Cookie header. */
export function refreshCookieOf(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((c) => c.startsWith('muster_rt='));
  const value = cookie?.split(';')[0]?.slice('muster_rt='.length);
  return value ? decodeURIComponent(value) : undefined;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  userId: string;
  companyId: string;
  email: string;
}

/** Registers a new company with an owner and returns the owner's session. */
export async function registerCompany(label = 'co'): Promise<Session> {
  const email = uniqueEmail(`owner.${label}`);
  const res = await request(app)
    .post('/auth/register')
    .send({ companyName: `${label} Services`, firstName: label, lastName: 'Owner', email, password: PASSWORD });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    accessToken: res.body.data.accessToken,
    refreshToken: refreshCookieOf(res)!,
    userId: res.body.data.user.id,
    companyId: res.body.data.company.id,
    email,
  };
}

export async function login(email: string, password = PASSWORD): Promise<Session> {
  const res = await request(app).post('/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    accessToken: res.body.data.accessToken,
    refreshToken: refreshCookieOf(res)!,
    userId: res.body.data.user.id,
    companyId: res.body.data.user.companyId,
    email,
  };
}

/**
 * Creates a user with the given role (plus its linked employee, contractor,
 * or customer record) directly in the database, then logs in as them.
 */
export async function createUserAndLogin(
  companyId: string,
  role: Role,
): Promise<Session & { profileId: string | null }> {
  const email = uniqueEmail(role);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO users (company_id, email, password_hash, role, first_name, last_name) VALUES ($1, $2, $3, $4, 'Test', $5) RETURNING id`,
    [companyId, email, await hashPassword(PASSWORD), role, role],
  );
  const userId = rows[0]!.id;
  let profileId: string | null = null;
  if (role === 'employee' || role === 'admin') {
    profileId = (
      await pool.query(`INSERT INTO employees (company_id, user_id, first_name, last_name) VALUES ($1, $2, 'Test', $3) RETURNING id`, [
        companyId,
        userId,
        role,
      ])
    ).rows[0].id;
  } else if (role === 'contractor') {
    profileId = (
      await pool.query(
        `INSERT INTO contractors (company_id, user_id, first_name, last_name, email) VALUES ($1, $2, 'Test', $3, $4) RETURNING id`,
        [companyId, userId, 'contractor', email],
      )
    ).rows[0].id;
  } else if (role === 'customer') {
    profileId = (
      await pool.query(
        `INSERT INTO customers (company_id, user_id, first_name, last_name, email) VALUES ($1, $2, 'Test', $3, $4) RETURNING id`,
        [companyId, userId, 'customer', email],
      )
    ).rows[0].id;
  }
  return { ...(await login(email)), profileId };
}

export const bearer = (s: { accessToken: string }) => ({ Authorization: `Bearer ${s.accessToken}` });
export const withRefresh = (token: string) => ({ Cookie: `muster_rt=${encodeURIComponent(token)}` });
