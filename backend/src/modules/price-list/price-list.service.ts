import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { isUniqueViolation } from '../users/users.repo.ts';
import * as repo from './price-list.repo.ts';
import type { CreateItemInput, ListItemsInput, UpdateItemInput } from './price-list.schemas.ts';

function mapError(err: unknown): unknown {
  return isUniqueViolation(err, repo.NAME_CONSTRAINT)
    ? conflict('This name is already on the list, or was taken off it')
    : err;
}

export async function list(auth: AuthContext, q: ListItemsInput) {
  const { items, total } = await repo.list(pool, auth.companyId, q);
  return paginated(items, q, total);
}

export async function create(auth: AuthContext, input: CreateItemInput) {
  try {
    return await repo.insert(pool, auth.companyId, input);
  } catch (err) {
    throw mapError(err);
  }
}

export async function update(auth: AuthContext, id: string, input: UpdateItemInput) {
  try {
    const item = await repo.update(pool, auth.companyId, id, input);
    if (!item) throw notFound('Price list item');
    return item;
  } catch (err) {
    throw mapError(err);
  }
}
