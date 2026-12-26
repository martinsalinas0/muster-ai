import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { unauthorized } from '../../lib/errors.ts';
import * as repo from './company.repo.ts';
import type { UpdateCompanyInput } from './company.schemas.ts';

export async function get({ companyId }: AuthContext) {
  const company = await repo.findDetails(pool, companyId);
  if (!company) throw unauthorized('Company no longer exists');
  return { id: companyId, ...company };
}

export async function update({ companyId }: AuthContext, input: UpdateCompanyInput) {
  const company = await repo.update(pool, companyId, input);
  if (!company) throw unauthorized('Company no longer exists');
  return company;
}
