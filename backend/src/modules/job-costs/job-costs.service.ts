import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { conflict, invalidReference, notFound, validationError } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findById as findJob, type Job } from '../jobs/jobs.repo.ts';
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
    const job = await jobOf(client, auth.companyId, jobId, { forUpdate: true });
    const { count } = await repo.sum(client, auth.companyId, jobId);
    if (count >= MAX_COSTS) throw conflict(`A job can have at most ${MAX_COSTS} costs`);
    if (input.contractorId) await checkContractor(client, auth.companyId, job, input.contractorId);
    return repo.insert(client, auth.companyId, jobId, { ...input, updatedByName: await nameOf(client, auth) });
  });
}

export async function update(auth: AuthContext, jobId: string, id: string, input: UpdateCostInput) {
  const { companyId } = auth;
  return withTransaction(async (client) => {
    const cost = await unpaid(client, companyId, jobId, id);
    const changes: UpdateCostInput & { paidOn?: null } = { ...input };
    if (input.contractorId) {
      if ((input.kind ?? cost.kind) !== 'contractor') {
        throw validationError([{ path: 'contractorId', message: 'Only a contractor cost can name a contractor' }]);
      }
      if (input.contractorId !== cost.contractorId) await checkContractor(client, companyId, await jobOf(client, companyId, jobId), input.contractorId);
    } else if (input.kind && input.kind !== 'contractor') changes.contractorId = null;
    // The day belonged to a contractor who was deleted since: no other kind of cost has one, and nobody else was paid.
    if (cost.paidOn && (changes.contractorId || (input.kind && input.kind !== 'contractor'))) changes.paidOn = null;
    return (await repo.update(client, companyId, jobId, id, { ...changes, updatedByName: await nameOf(client, auth) }))!;
  });
}

export async function remove({ companyId }: AuthContext, jobId: string, id: string) {
  return withTransaction(async (client) => {
    await unpaid(client, companyId, jobId, id);
    await repo.remove(client, companyId, jobId, id);
    return { id, deleted: true as const };
  });
}

/** What a contractor was paid stays as it was: they can see it. */
async function unpaid(db: Queryable, companyId: string, jobId: string, id: string) {
  const cost = await repo.findForUpdate(db, companyId, jobId, id);
  if (!cost) throw notFound('Cost');
  if (cost.paidOn && cost.contractorId) throw conflict('This was already paid. Mark it as not paid first');
  return cost;
}

/** Only someone on the job can be owed for it. */
async function checkContractor(db: Queryable, companyId: string, job: Job, contractorId: string) {
  if (!(await belongsToCompany(db, companyId, 'contractors', contractorId))) throw invalidReference('contractorId');
  if (job.contractorId !== contractorId && !job.crew.some(({ kind, id }) => kind === 'contractor' && id === contractorId)) {
    throw conflict('This contractor is not on the job');
  }
}
