import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { invalidReference, notFound } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import * as repo from './days-off.repo.ts';
import type { CreateDaysOffInput, ListDaysOffInput } from './days-off.schemas.ts';

export async function list({ companyId }: AuthContext, q: ListDaysOffInput) {
  const { items, total } = await repo.list(pool, companyId, q);
  return paginated(items, q, total);
}

export async function create({ companyId }: AuthContext, input: CreateDaysOffInput) {
  const field = input.employeeId ? 'employeeId' : 'contractorId';
  const table = input.employeeId ? 'employees' : 'contractors';
  try {
    return await withTransaction(async (client) => {
      if (!(await belongsToCompany(client, companyId, table, input[field]!))) throw invalidReference(field);
      return repo.insert(client, companyId, input);
    });
  } catch (err) {
    // Deleted after the check.
    throw isForeignKeyViolation(err) ? invalidReference(field) : err;
  }
}

export async function remove({ companyId }: AuthContext, id: string) {
  if (!(await repo.remove(pool, companyId, id))) throw notFound('Days off');
  return { id, deleted: true as const };
}
