import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { nameOf } from '../users/caller.ts';
import * as repo from './job-costs.repo.ts';
import type { CreateCostInput, ListCostsInput, UpdateCostInput } from './job-costs.schemas.ts';

const MAX_COSTS = 100;

async function jobOf(db: Queryable, companyId: string, jobId: string, options?: { forUpdate: boolean }) {
  const job = await findJob(db, companyId, jobId, {}, options);
  if (!job) throw notFound('Job');
  return job;
}

/** The costs, and what is left of the job's price after them. */
export async function list({ companyId }: AuthContext, jobId: string, q: ListCostsInput) {
  const { amountCents: priceCents } = await jobOf(pool, companyId, jobId);
  const { count, costCents } = await repo.sum(pool, companyId, jobId);
  return {
    ...paginated(await repo.list(pool, companyId, jobId, q), q, count),
    totals: { priceCents, costCents, profitCents: priceCents === null ? null : priceCents - costCents },
  };
}

export async function create(auth: AuthContext, jobId: string, input: CreateCostInput) {
  return withTransaction(async (client) => {
    // Locked, so that two at once cannot pass the limit.
    await jobOf(client, auth.companyId, jobId, { forUpdate: true });
    const { count } = await repo.sum(client, auth.companyId, jobId);
    if (count >= MAX_COSTS) throw conflict(`A job can have at most ${MAX_COSTS} costs`);
    return repo.insert(client, auth.companyId, jobId, { ...input, updatedByName: await nameOf(client, auth) });
  });
}

export async function update(auth: AuthContext, jobId: string, id: string, input: UpdateCostInput) {
  const cost = await repo.update(pool, auth.companyId, jobId, id, { ...input, updatedByName: await nameOf(pool, auth) });
  if (!cost) throw notFound('Cost');
  return cost;
}

export async function remove({ companyId }: AuthContext, jobId: string, id: string) {
  if (!(await repo.remove(pool, companyId, jobId, id))) throw notFound('Cost');
  return { id, deleted: true as const };
}
