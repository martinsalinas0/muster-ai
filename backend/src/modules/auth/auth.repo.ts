import { randomUUID } from 'node:crypto';
import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { Role } from '../../auth/roles.ts';

export interface UserRow {
  id: string;
  company_id: string;
  email: string;
  password_hash: string;
  role: Role;
  name: string;
}

export interface RefreshTokenRow {
  id: string;
  company_id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface PublicUser {
  id: string;
  companyId: string;
  email: string;
  name: string;
  role: Role;
}

export const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  companyId: u.company_id,
  email: u.email,
  name: u.name,
  role: u.role,
});

// --- Pre-authentication lookups --------------------------------------------
// These two queries run before the caller has a company (login by globally
// unique email, refresh by globally unique token hash), so they cannot use
// tenantQuery. Everything after them is scoped to the company they return.

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRow | undefined> {
  const { rows } = await db.query<UserRow>(
    'SELECT id, company_id, email, password_hash, role, name FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  return rows[0];
}

export async function findRefreshTokenForUpdate(db: Queryable, tokenHash: string): Promise<RefreshTokenRow | undefined> {
  const { rows } = await db.query<RefreshTokenRow>(
    `SELECT id, company_id, user_id, family_id, expires_at, revoked_at
       FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
    [tokenHash],
  );
  return rows[0];
}

// --- Company creation -------------------------------------------------------

export async function insertCompany(db: Queryable, name: string): Promise<{ id: string; name: string }> {
  const { rows } = await db.query<{ id: string; name: string }>(
    'INSERT INTO companies (name) VALUES ($1) RETURNING id, name',
    [name],
  );
  return rows[0]!;
}

// --- Tenant-scoped queries --------------------------------------------------

export async function insertUser(
  db: Queryable,
  companyId: string,
  u: { email: string; passwordHash: string; role: Role; name: string },
): Promise<UserRow> {
  const { rows } = await tenantQuery<UserRow>(
    db,
    companyId,
    `INSERT INTO users (company_id, email, password_hash, role, name)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, company_id, email, password_hash, role, name`,
    [u.email, u.passwordHash, u.role, u.name],
  );
  return rows[0]!;
}

export async function findUserById(db: Queryable, companyId: string, userId: string): Promise<UserRow | undefined> {
  const { rows } = await tenantQuery<UserRow>(
    db,
    companyId,
    'SELECT id, company_id, email, password_hash, role, name FROM users WHERE company_id = $1 AND id = $2',
    [userId],
  );
  return rows[0];
}

/** False if the user's linked employee or contractor record is deactivated. */
export async function isLoginActive(db: Queryable, companyId: string, userId: string): Promise<boolean> {
  const { rows } = await tenantQuery(
    db,
    companyId,
    `SELECT 1 FROM employees WHERE company_id = $1 AND user_id = $2 AND NOT is_active
     UNION ALL
     SELECT 1 FROM contractors WHERE company_id = $1 AND user_id = $2 AND NOT is_active`,
    [userId],
  );
  return rows.length === 0;
}

export async function findCompany(db: Queryable, companyId: string): Promise<{ id: string; name: string } | undefined> {
  // companies is the tenant root: its own id is the company_id.
  const { rows } = await db.query<{ id: string; name: string }>('SELECT id, name FROM companies WHERE id = $1', [
    companyId,
  ]);
  return rows[0];
}

export async function insertRefreshToken(
  db: Queryable,
  companyId: string,
  t: { userId: string; tokenHash: string; familyId: string | null; expiresAt: Date },
): Promise<{ id: string }> {
  // A new login starts a new family (family_id = the token's own id).
  const id = randomUUID();
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO refresh_tokens (company_id, id, user_id, token_hash, family_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [id, t.userId, t.tokenHash, t.familyId ?? id, t.expiresAt],
  );
  return rows[0]!;
}

export async function markRefreshTokenRotated(db: Queryable, companyId: string, id: string, replacedBy: string) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $3 WHERE company_id = $1 AND id = $2',
    [id, replacedBy],
  );
}

export async function revokeRefreshToken(db: Queryable, companyId: string, id: string) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE refresh_tokens SET revoked_at = now() WHERE company_id = $1 AND id = $2 AND revoked_at IS NULL',
    [id],
  );
}

export async function revokeAllUserRefreshTokens(db: Queryable, companyId: string, userId: string): Promise<number> {
  const r = await tenantQuery(
    db,
    companyId,
    'UPDATE refresh_tokens SET revoked_at = now() WHERE company_id = $1 AND user_id = $2 AND revoked_at IS NULL',
    [userId],
  );
  return r.rowCount ?? 0;
}

export type Profile =
  | { type: 'employee'; id: string; name: string; phone: string | null; jobTitle: string | null }
  | { type: 'contractor'; id: string; name: string; email: string; phone: string | null; trade: string | null }
  | { type: 'customer'; id: string; name: string; email: string | null; phone: string | null }
  | null;

export async function findProfile(db: Queryable, companyId: string, userId: string, role: Role): Promise<Profile> {
  if (role === 'employee') {
    const { rows } = await tenantQuery(
      db,
      companyId,
      'SELECT id, name, phone, job_title FROM employees WHERE company_id = $1 AND user_id = $2',
      [userId],
    );
    const r = rows[0];
    return r ? { type: 'employee', id: r.id, name: r.name, phone: r.phone, jobTitle: r.job_title } : null;
  }
  if (role === 'contractor') {
    const { rows } = await tenantQuery(
      db,
      companyId,
      'SELECT id, name, email, phone, trade FROM contractors WHERE company_id = $1 AND user_id = $2',
      [userId],
    );
    const r = rows[0];
    return r ? { type: 'contractor', id: r.id, name: r.name, email: r.email, phone: r.phone, trade: r.trade } : null;
  }
  if (role === 'customer') {
    const { rows } = await tenantQuery(
      db,
      companyId,
      'SELECT id, name, email, phone FROM customers WHERE company_id = $1 AND user_id = $2',
      [userId],
    );
    const r = rows[0];
    return r ? { type: 'customer', id: r.id, name: r.name, email: r.email, phone: r.phone } : null;
  }
  return null;
}
