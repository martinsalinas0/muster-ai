import { randomUUID } from 'node:crypto';
import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { NAME_COLUMNS, toName, type NameParts, type NameRow } from '../../lib/names.ts';
import type { Role } from '../../auth/roles.ts';

export interface UserRow extends NameRow {
  id: string;
  company_id: string;
  email: string;
  password_hash: string;
  role: Role;
  is_operator: boolean;
}

export interface RefreshTokenRow {
  id: string;
  company_id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface PublicUser extends NameParts {
  id: string;
  companyId: string;
  email: string;
  name: string;
  role: Role;
  /** Only there for whoever runs Muster. The API checks it again on every call. */
  isOperator?: true;
}

const USER_COLUMNS = `id, company_id, email, password_hash, role, is_operator, ${NAME_COLUMNS}`;

export const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  companyId: u.company_id,
  email: u.email,
  ...toName(u),
  role: u.role,
  ...(u.is_operator && { isOperator: true }),
});

// --- Pre-authentication lookups --------------------------------------------
// These four queries run before the caller has a company (login by globally
// unique email; refresh, password reset, and a new login email by globally
// unique token hash), so
// they cannot use tenantQuery. Everything after them is scoped to the company
// they return.

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRow | undefined> {
  const { rows } = await db.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`,
    [email],
  );
  return rows[0];
}

export async function findRefreshToken(
  db: Queryable,
  tokenHash: string,
  options: { forUpdate?: boolean } = {},
): Promise<RefreshTokenRow | undefined> {
  const { rows } = await db.query<RefreshTokenRow>(
    `SELECT id, company_id, user_id, family_id, expires_at, revoked_at
       FROM refresh_tokens WHERE token_hash = $1${options.forUpdate ? ' FOR UPDATE' : ''}`,
    [tokenHash],
  );
  return rows[0];
}

/** A reset token that is unused and unexpired. */
export async function findUsableResetToken(
  db: Queryable,
  tokenHash: string,
): Promise<{ id: string; company_id: string; user_id: string } | undefined> {
  const { rows } = await db.query<{ id: string; company_id: string; user_id: string }>(
    `SELECT id, company_id, user_id FROM password_reset_tokens
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  return rows[0];
}

/** A new login email whose link is unused and unexpired. */
export async function findEmailChange(
  db: Queryable,
  tokenHash: string,
): Promise<{ id: string; company_id: string; user_id: string; email: string } | undefined> {
  const { rows } = await db.query<{ id: string; company_id: string; user_id: string; email: string }>(
    `SELECT id, company_id, user_id, email FROM email_changes
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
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
  u: {
    email: string;
    passwordHash: string;
    role: Role;
    firstName: string | null;
    lastName: string | null;
    businessName?: string | null;
  },
): Promise<UserRow> {
  const { rows } = await tenantQuery<UserRow>(
    db,
    companyId,
    `INSERT INTO users (company_id, email, password_hash, role, first_name, last_name, business_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${USER_COLUMNS}`,
    [u.email, u.passwordHash, u.role, u.firstName, u.lastName, u.businessName ?? null],
  );
  return rows[0]!;
}

export async function findUserById(db: Queryable, companyId: string, userId: string): Promise<UserRow | undefined> {
  const { rows } = await tenantQuery<UserRow>(
    db,
    companyId,
    `SELECT ${USER_COLUMNS} FROM users WHERE company_id = $1 AND id = $2`,
    [userId],
  );
  return rows[0];
}

/**
 * Reads the user and holds their row until the transaction ends. Login,
 * refresh, and every change of password or email take this lock first, so a
 * session started at the same moment can never survive the change.
 */
export async function lockUser(db: Queryable, companyId: string, userId: string): Promise<UserRow | undefined> {
  const { rows } = await tenantQuery<UserRow>(
    db,
    companyId,
    `SELECT ${USER_COLUMNS} FROM users
      WHERE company_id = $1 AND id = $2 FOR UPDATE`,
    [userId],
  );
  return rows[0];
}

export async function setPasswordHash(db: Queryable, companyId: string, userId: string, passwordHash: string) {
  await tenantQuery(db, companyId, 'UPDATE users SET password_hash = $3 WHERE company_id = $1 AND id = $2', [
    userId,
    passwordHash,
  ]);
}

export async function setRole(db: Queryable, companyId: string, userId: string, role: Role) {
  await tenantQuery(db, companyId, 'UPDATE users SET role = $3 WHERE company_id = $1 AND id = $2', [userId, role]);
}

export async function setEmail(db: Queryable, companyId: string, userId: string, email: string) {
  await tenantQuery(db, companyId, 'UPDATE users SET email = $3 WHERE company_id = $1 AND id = $2', [userId, email]);
}

// --- Password reset tokens --------------------------------------------------

export async function countRecentResetTokens(db: Queryable, companyId: string, userId: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM password_reset_tokens
      WHERE company_id = $1 AND user_id = $2 AND created_at > now() - interval '1 hour'`,
    [userId],
  );
  return rows[0]!.n;
}

export async function insertResetToken(
  db: Queryable,
  companyId: string,
  t: { userId: string; tokenHash: string; ttlMinutes: number },
): Promise<string> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO password_reset_tokens (company_id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4)) RETURNING id`,
    [t.userId, t.tokenHash, t.ttlMinutes],
  );
  return rows[0]!.id;
}

/** Marks the token used. False if it was already used, cancelled, or expired. */
export async function consumeResetToken(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    `UPDATE password_reset_tokens SET used_at = now()
      WHERE company_id = $1 AND id = $2 AND used_at IS NULL AND expires_at > now()`,
    [id],
  );
  return result.rowCount === 1;
}

export async function cancelResetTokens(db: Queryable, companyId: string, userId: string) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE password_reset_tokens SET used_at = now() WHERE company_id = $1 AND user_id = $2 AND used_at IS NULL',
    [userId],
  );
}

export async function deleteResetToken(db: Queryable, companyId: string, id: string) {
  await tenantQuery(db, companyId, 'DELETE FROM password_reset_tokens WHERE company_id = $1 AND id = $2', [id]);
}

/** Removes the user's tokens that are too old to matter for the hourly limit. */
export async function deleteOldResetTokens(db: Queryable, companyId: string, userId: string) {
  await tenantQuery(
    db,
    companyId,
    `DELETE FROM password_reset_tokens
      WHERE company_id = $1 AND user_id = $2 AND created_at < now() - interval '1 day'`,
    [userId],
  );
}

// --- New login emails waiting to be confirmed --------------------------------

export async function countRecentEmailChanges(db: Queryable, companyId: string, userId: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM email_changes
      WHERE company_id = $1 AND user_id = $2 AND created_at > now() - interval '1 hour'`,
    [userId],
  );
  return rows[0]!.n;
}

export async function insertEmailChange(
  db: Queryable,
  companyId: string,
  c: { userId: string; email: string; tokenHash: string; ttlMinutes: number },
): Promise<string> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO email_changes (company_id, user_id, email, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5)) RETURNING id`,
    [c.userId, c.email, c.tokenHash, c.ttlMinutes],
  );
  return rows[0]!.id;
}

/** Marks the link used. False if it was already used, cancelled, or expired. */
export async function consumeEmailChange(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    `UPDATE email_changes SET used_at = now()
      WHERE company_id = $1 AND id = $2 AND used_at IS NULL AND expires_at > now()`,
    [id],
  );
  return result.rowCount === 1;
}

export async function cancelEmailChanges(db: Queryable, companyId: string, userId: string) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE email_changes SET used_at = now() WHERE company_id = $1 AND user_id = $2 AND used_at IS NULL',
    [userId],
  );
}

export async function deleteEmailChange(db: Queryable, companyId: string, id: string) {
  await tenantQuery(db, companyId, 'DELETE FROM email_changes WHERE company_id = $1 AND id = $2', [id]);
}

/** Removes the user's links that are too old to matter for the hourly limit. */
export async function deleteOldEmailChanges(db: Queryable, companyId: string, userId: string) {
  await tenantQuery(
    db,
    companyId,
    `DELETE FROM email_changes
      WHERE company_id = $1 AND user_id = $2 AND created_at < now() - interval '1 day'`,
    [userId],
  );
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

/**
 * True if a refresh replaced this token within the last few seconds and its
 * session is still alive. A browser that reloads during a refresh never sees
 * the replacement and sends the old token again, which is not theft.
 */
export async function wasJustRotated(
  db: Queryable,
  companyId: string,
  tokenId: string,
  graceSeconds: number,
): Promise<boolean> {
  const { rows } = await tenantQuery(
    db,
    companyId,
    `SELECT 1 FROM refresh_tokens t
      WHERE t.company_id = $1 AND t.id = $2
        AND t.replaced_by IS NOT NULL
        AND t.revoked_at > now() - make_interval(secs => $3)
        AND EXISTS (SELECT 1 FROM refresh_tokens live
                     WHERE live.company_id = $1 AND live.family_id = t.family_id
                       AND live.revoked_at IS NULL AND live.expires_at > now())`,
    [tokenId, graceSeconds],
  );
  return rows.length > 0;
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

/** Ends one session: every token descended from the same login. */
export async function revokeRefreshTokenFamily(db: Queryable, companyId: string, familyId: string) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE refresh_tokens SET revoked_at = now() WHERE company_id = $1 AND family_id = $2 AND revoked_at IS NULL',
    [familyId],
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

/**
 * Ends every session by forgetting its tokens. Used when a login changes:
 * a merely revoked token presented later by another device would look like
 * theft and end the new session too.
 */
export async function deleteAllUserRefreshTokens(db: Queryable, companyId: string, userId: string) {
  await tenantQuery(db, companyId, 'DELETE FROM refresh_tokens WHERE company_id = $1 AND user_id = $2', [userId]);
}

export type Profile =
  | { type: 'employee'; id: string; firstName: string; lastName: string | null; name: string; phone: string | null; jobTitle: string | null }
  | ({ type: 'contractor'; id: string; name: string; email: string; phone: string | null; trade: string | null } & NameParts)
  | ({ type: 'customer'; id: string; name: string; email: string | null; phone: string | null } & NameParts)
  | null;

export async function findProfile(db: Queryable, companyId: string, userId: string, role: Role): Promise<Profile> {
  if (role === 'employee' || role === 'admin') {
    const { rows } = await tenantQuery(
      db,
      companyId,
      'SELECT id, first_name, last_name, name, phone, job_title FROM employees WHERE company_id = $1 AND user_id = $2',
      [userId],
    );
    const r = rows[0];
    if (!r) return null;
    const { id, first_name: firstName, last_name: lastName, name, phone, job_title: jobTitle } = r;
    return { type: 'employee', id, firstName, lastName, name, phone, jobTitle };
  }
  if (role === 'contractor') {
    const { rows } = await tenantQuery<NameRow & { id: string; email: string; phone: string | null; trade: string | null }>(
      db,
      companyId,
      `SELECT id, ${NAME_COLUMNS}, email, phone, trade FROM contractors WHERE company_id = $1 AND user_id = $2`,
      [userId],
    );
    const r = rows[0];
    return r ? { type: 'contractor', id: r.id, ...toName(r), email: r.email, phone: r.phone, trade: r.trade } : null;
  }
  if (role === 'customer') {
    const { rows } = await tenantQuery<NameRow & { id: string; email: string | null; phone: string | null }>(
      db,
      companyId,
      `SELECT id, ${NAME_COLUMNS}, email, phone FROM customers WHERE company_id = $1 AND user_id = $2`,
      [userId],
    );
    const r = rows[0];
    return r ? { type: 'customer', id: r.id, ...toName(r), email: r.email, phone: r.phone } : null;
  }
  return null;
}
