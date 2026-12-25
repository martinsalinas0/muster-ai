import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

/** Deletes a login in the company (cascades to its refresh tokens). */
export async function deleteUser(db: Queryable, companyId: string, userId: string): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM users WHERE company_id = $1 AND id = $2', [userId]);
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
