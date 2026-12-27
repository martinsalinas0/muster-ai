import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { NAME_COLUMNS, type NameParts, type NameRow } from '../../lib/names.ts';

/** Deletes a login in the company (cascades to its refresh tokens). */
export async function deleteUser(db: Queryable, companyId: string, userId: string): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM users WHERE company_id = $1 AND id = $2', [userId]);
}

/**
 * The login emails of the people to tell when a customer answers a quote or
 * someone asks for work: the owners, and the active admins if the company
 * turned that on.
 */
export async function noticeRecipients(db: Queryable, companyId: string): Promise<string[]> {
  const { rows } = await tenantQuery<{ email: string }>(
    db,
    companyId,
    `SELECT u.email FROM users u JOIN companies c ON c.id = u.company_id
      WHERE u.company_id = $1
        AND (u.role = 'owner' OR (u.role = 'admin' AND c.email_admins_on_quote_answer))
        AND NOT EXISTS (SELECT 1 FROM employees e
                         WHERE e.company_id = $1 AND e.user_id = u.id AND NOT e.is_active)
      ORDER BY u.email`,
  );
  return rows.map((r) => r.email);
}

/** Keeps the login's name in step with its employee, contractor, or customer. */
export async function renameUser(
  db: Queryable,
  companyId: string,
  userId: string,
  name: Pick<NameParts, 'firstName' | 'lastName'> & { businessName?: string | null },
): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    'UPDATE users SET first_name = $3, last_name = $4, business_name = $5 WHERE company_id = $1 AND id = $2',
    [userId, name.firstName, name.lastName, name.businessName ?? null],
  );
}

/** Records that may exist without a login. Fixed names, never caller input. */
export type LoginlessTable = 'customers' | 'contractors';

/** Reads a customer or contractor and holds its row until the transaction ends. */
export async function lockPerson(db: Queryable, companyId: string, table: LoginlessTable, id: string) {
  const active = table === 'contractors' ? 'is_active' : 'true AS is_active';
  const { rows } = await tenantQuery<NameRow & { user_id: string | null; is_active: boolean }>(
    db,
    companyId,
    `SELECT ${NAME_COLUMNS}, user_id, ${active} FROM ${table} WHERE company_id = $1 AND id = $2 FOR UPDATE`,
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
