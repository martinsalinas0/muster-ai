import type { AuthContext } from '../../auth/roles.ts';
import { pool, type Queryable } from '../../db/pool.ts';
import * as repo from './customer-access.repo.ts';

const NOTHING: repo.CustomerAccess = { phone: false, email: false, address: false, notes: false };
const EVERYTHING: repo.CustomerAccess = { phone: true, email: true, address: true, notes: true };

/** The parts of a customer the caller may see. Read each time, so a switch works at once. */
export async function customerAccessOf(db: Queryable, auth: AuthContext): Promise<repo.CustomerAccess> {
  if (auth.role === 'owner' || auth.role === 'admin') return EVERYTHING;
  if (auth.role === 'employee' || auth.role === 'contractor') return (await repo.findAll(db, auth.companyId))[auth.role];
  return NOTHING;
}

/** The switches of both roles. */
export async function get(auth: AuthContext) {
  const { employee, contractor } = await repo.findAll(pool, auth.companyId);
  const { notes: _, ...switches } = contractor;
  return { employee, contractor: switches };
}

export async function update(auth: AuthContext, role: repo.LimitedRole, change: Partial<repo.CustomerAccess>) {
  await repo.save(pool, auth.companyId, role, change);
  return get(auth);
}
