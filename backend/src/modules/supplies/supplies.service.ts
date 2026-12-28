import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction } from '../../db/pool.ts';
import { conflict, invalidReference, notFound } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { nameOf } from '../users/caller.ts';
import * as repo from './supplies.repo.ts';
import type { CreateSupplyInput, ListOnJobInput, ListSuppliesInput, UpdateSupplyInput } from './supplies.schemas.ts';

const MAX_PER_JOB = 100;

export async function listOnJob({ companyId }: AuthContext, jobId: string, q: ListOnJobInput) {
  if (!(await findJob(pool, companyId, jobId))) throw notFound('Job');
  const { items, total } = await repo.listOnJob(pool, companyId, jobId, q);
  return paginated(items, q, total);
}

export async function listOpen({ companyId }: AuthContext, q: ListSuppliesInput) {
  const { items, total } = await repo.listOpen(pool, companyId, q);
  return paginated(items, q, total);
}

export function create({ companyId }: AuthContext, jobId: string, input: CreateSupplyInput) {
  return withTransaction(async (client) => {
    // Locked so the limit holds, and the job cannot be deleted before this is saved.
    if (!(await findJob(client, companyId, jobId, {}, { forUpdate: true }))) throw notFound('Job');
    if ((await repo.countOnJob(client, companyId, jobId)) >= MAX_PER_JOB) {
      throw conflict(`There is room for ${MAX_PER_JOB} things on a job. Remove some first`);
    }
    return repo.insert(client, companyId, jobId, input);
  });
}

export async function update({ companyId }: AuthContext, jobId: string, id: string, input: UpdateSupplyInput) {
  const supply = await repo.update(pool, companyId, jobId, id, input);
  if (!supply) throw notFound('Item');
  return supply;
}

/** All of them or none, so the list never shows half of what was ticked. */
export async function setGot(auth: AuthContext, ids: string[], isGot: boolean) {
  const unique = [...new Set(ids)];
  await withTransaction(async (client) => {
    const byName = isGot ? await nameOf(client, auth) : null;
    if ((await repo.setGot(client, auth.companyId, unique, byName)) !== unique.length) throw invalidReference('ids');
  });
  return { ids: unique, isGot };
}

export async function remove({ companyId }: AuthContext, jobId: string, id: string) {
  if (!(await repo.remove(pool, companyId, jobId, id))) throw notFound('Item');
  return { id, deleted: true as const };
}
