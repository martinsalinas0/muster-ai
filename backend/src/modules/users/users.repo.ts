import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

/** Deletes a login in the company (cascades to its refresh tokens). */
export async function deleteUser(db: Queryable, companyId: string, userId: string): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM users WHERE company_id = $1 AND id = $2', [userId]);
}

/** Keeps the login's name in step with its employee, contractor, or customer. */
export async function renameUser(db: Queryable, companyId: string, userId: string, name: string): Promise<void> {
  await tenantQuery(db, companyId, 'UPDATE users SET name = $3 WHERE company_id = $1 AND id = $2', [userId, name]);
}

/** Records that may exist without a login. Fixed names, never caller input. */
export type LoginlessTable = 'customers' | 'contractors';

/** Reads a customer or contractor and holds its row until the transaction ends. */
export async function lockPerson(db: Queryable, companyId: string, table: LoginlessTable, id: string) {
  const active = table === 'contractors' ? 'is_active' : 'true AS is_active';
  const { rows } = await tenantQuery<{ name: string; user_id: string | null; is_active: boolean }>(
    db,
    companyId,
    `SELECT name, user_id, ${active} FROM ${table} WHERE company_id = $1 AND id = $2 FOR UPDATE`,
    [id],
  );
  return rows[0];
}

export async function linkUser(db: Queryable, companyId: string, table: LoginlessTable, id: string, userId: string) {
  await tenantQuery(db, companyId, `UPDATE ${table} SET user_id = $3 WHERE company_id = $1 AND id = $2`, [id, userId]);
}

/** True for a unique violation, optionally only of the named constraint or index. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { code?: string; constraint?: string };
  return e.code === '23505' && (constraint === undefined || e.constraint === constraint);
}

export function isForeignKeyViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23503';
}
