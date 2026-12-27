import type { AuthContext } from '../../auth/roles.ts';
import type { Queryable } from '../../db/pool.ts';
import { unauthorized } from '../../lib/errors.ts';
import { findUserById } from '../auth/auth.repo.ts';

/** The caller's name, for records of who did something. */
export async function nameOf(db: Queryable, { companyId, userId }: AuthContext): Promise<string> {
  const user = await findUserById(db, companyId, userId);
  if (!user) throw unauthorized('User no longer exists');
  return user.name;
}
