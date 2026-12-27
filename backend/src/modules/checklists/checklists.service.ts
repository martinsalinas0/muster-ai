import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { conflict, invalidReference, notFound, unauthorized } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findUserById } from '../auth/auth.repo.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { jobVisibility } from '../jobs/jobs.service.ts';
import { isUniqueViolation } from '../users/users.repo.ts';
import * as repo from './checklists.repo.ts';
import type { AddStepsInput, CreateChecklistInput, ListInput, UpdateChecklistInput } from './checklists.schemas.ts';

const MAX_PER_JOB = 100;

const mapError = (err: unknown): unknown =>
  isUniqueViolation(err, repo.NAME_CONSTRAINT) ? conflict('Another checklist already has this name') : err;

export async function list({ companyId }: AuthContext, q: ListInput) {
  const { items, total } = await repo.list(pool, companyId, q);
  return paginated(items, q, total);
}

export async function get({ companyId }: AuthContext, id: string) {
  const checklist = await repo.findById(pool, companyId, id);
  if (!checklist) throw notFound('Checklist');
  return checklist;
}

export async function create({ companyId }: AuthContext, input: CreateChecklistInput) {
  try {
    return await repo.insert(pool, companyId, input);
  } catch (err) {
    throw mapError(err);
  }
}

export async function update({ companyId }: AuthContext, id: string, input: UpdateChecklistInput) {
  try {
    const checklist = await repo.update(pool, companyId, id, input);
    if (!checklist) throw notFound('Checklist');
    return checklist;
  } catch (err) {
    throw mapError(err);
  }
}

export async function remove({ companyId }: AuthContext, id: string) {
  if (!(await repo.remove(pool, companyId, id))) throw notFound('Checklist');
  return { id, deleted: true as const };
}

export async function listSteps(auth: AuthContext, scope: Scope, jobId: string, q: ListInput) {
  if (!(await findJob(pool, auth.companyId, jobId, jobVisibility(auth, scope)))) throw notFound('Job');
  const { items, total } = await repo.listSteps(pool, auth.companyId, jobId, q);
  return paginated(items, q, total);
}

/** Copies a saved list onto a job. The caller holds the job, or has just made it. */
export async function copyToJob(db: Queryable, companyId: string, jobId: string, checklistId: string) {
  const checklist = await repo.findById(db, companyId, checklistId);
  if (!checklist) throw invalidReference('checklistId');
  await repo.addSteps(db, companyId, jobId, checklist.items);
}

export async function addSteps({ companyId }: AuthContext, jobId: string, input: AddStepsInput) {
  await withTransaction(async (client) => {
    if (!(await findJob(client, companyId, jobId, {}, { forUpdate: true }))) throw notFound('Job');
    if ('text' in input) await repo.addSteps(client, companyId, jobId, [input.text]);
    else await copyToJob(client, companyId, jobId, input.checklistId);
    if ((await repo.countSteps(client, companyId, jobId)) > MAX_PER_JOB) {
      throw conflict(`There is room for ${MAX_PER_JOB} steps on a job. Remove some first`);
    }
  });
  return { added: true as const };
}

export async function tick(auth: AuthContext, scope: Scope, jobId: string, id: string, isDone: boolean) {
  const { companyId, userId } = auth;
  return withTransaction(async (client) => {
    // Locked, so a contractor taken off the job this moment cannot still tick.
    if (!(await findJob(client, companyId, jobId, jobVisibility(auth, scope), { forUpdate: true }))) throw notFound('Job');
    const user = await findUserById(client, companyId, userId);
    if (!user) throw unauthorized('User no longer exists');
    const step = await repo.setDone(client, companyId, jobId, id, isDone ? user : null);
    if (!step) throw notFound('Step');
    return step;
  });
}

export async function removeStep({ companyId }: AuthContext, jobId: string, id: string) {
  if (!(await repo.removeStep(pool, companyId, jobId, id))) throw notFound('Step');
  return { id, deleted: true as const };
}
