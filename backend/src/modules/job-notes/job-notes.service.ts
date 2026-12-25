import { pool, withTransaction } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { notFound, unauthorized } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findUserById } from '../auth/auth.repo.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { jobVisibility } from '../jobs/jobs.service.ts';
import * as repo from './job-notes.repo.ts';
import type { CreateNoteInput, ListNotesInput, UpdateNoteInput } from './job-notes.schemas.ts';

/** What customers and contractors see: no sharing settings or user ids. */
const toShared = (n: repo.JobNote) => ({
  id: n.id,
  jobId: n.jobId,
  authorName: n.authorName,
  body: n.body,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

export async function list(auth: AuthContext, scope: Scope, jobId: string, q: ListNotesInput) {
  const vis = jobVisibility(auth, scope);
  if (!(await findJob(pool, auth.companyId, jobId, vis))) throw notFound('Job');
  const { items, total } = await repo.list(pool, auth.companyId, jobId, q, vis.own?.as ?? 'staff');
  return paginated(vis.own ? items.map(toShared) : items, q, total);
}

export async function create(auth: AuthContext, jobId: string, input: CreateNoteInput) {
  return withTransaction(async (client) => {
    // Locked so the job cannot be deleted before the note is saved.
    if (!(await findJob(client, auth.companyId, jobId, {}, { forUpdate: true }))) throw notFound('Job');
    const author = await findUserById(client, auth.companyId, auth.userId);
    if (!author) throw unauthorized('User no longer exists');
    return repo.insert(client, auth.companyId, {
      ...input,
      jobId,
      authorUserId: author.id,
      authorName: author.name,
    });
  });
}

export async function update(auth: AuthContext, jobId: string, id: string, input: UpdateNoteInput) {
  const note = await repo.update(pool, auth.companyId, jobId, id, input);
  if (!note) throw notFound('Note');
  return note;
}

export async function remove(auth: AuthContext, jobId: string, id: string) {
  if (!(await repo.remove(pool, auth.companyId, jobId, id))) throw notFound('Note');
  return { id, deleted: true as const };
}
