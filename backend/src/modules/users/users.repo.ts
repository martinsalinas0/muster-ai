import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

/** Deletes a login in the company (cascades to its refresh tokens). */
export async function deleteUser(db: Queryable, companyId: string, userId: string): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM users WHERE company_id = $1 AND id = $2', [userId]);
}

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

export function isForeignKeyViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23503';
}
