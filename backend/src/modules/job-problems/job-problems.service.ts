import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction } from '../../db/pool.ts';
import { runInBackground } from '../../lib/background.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { jobVisibility } from '../jobs/jobs.service.ts';
import { nameOf } from '../users/caller.ts';
import { noticeRecipients } from '../users/users.repo.ts';
import { problemEmail } from './job-problems.emails.ts';
import * as repo from './job-problems.repo.ts';
import type { ListProblemsInput } from './job-problems.schemas.ts';

const MAX_OPEN_PER_JOB = 20;
/** For one company. The dashboard shows the rest. */
export const MAX_NOTICES_PER_DAY = 20;

/** Contractors see only what they reported themselves. */
export async function list(auth: AuthContext, scope: Scope, jobId: string, q: ListProblemsInput) {
  if (!(await findJob(pool, auth.companyId, jobId, jobVisibility(auth, scope)))) throw notFound('Job');
  const { items, total } = await repo.list(pool, auth.companyId, jobId, q, scope === 'own' ? auth.userId : null);
  return paginated(items, q, total);
}

/** Emails the owners, and admins if turned on. Call it only once the problem is saved. */
function tellCompany(companyId: string, jobId: string, id: string) {
  runInBackground('job problem notice', async () => {
    if (!(await repo.markNotified(pool, companyId, id, MAX_NOTICES_PER_DAY))) return;
    for (const to of await noticeRecipients(pool, companyId)) {
      // On its own, so that one bad address does not stop the others.
      runInBackground('job problem notice', () => mailer.send(problemEmail(to, jobId)));
    }
  });
}

export async function create(auth: AuthContext, scope: Scope, jobId: string, body: string) {
  const { companyId, userId } = auth;
  const problem = await withTransaction(async (client) => {
    // Locked so the limit holds, and the job cannot be deleted before the problem is saved.
    if (!(await findJob(client, companyId, jobId, jobVisibility(auth, scope), { forUpdate: true }))) throw notFound('Job');
    if ((await repo.countOpen(client, companyId, jobId)) >= MAX_OPEN_PER_JOB) {
      throw conflict(`This job already has ${MAX_OPEN_PER_JOB} open problems`);
    }
    return repo.insert(client, companyId, { jobId, body, userId, userName: await nameOf(client, auth) });
  });
  tellCompany(companyId, jobId, problem.id);
  return problem;
}

export async function resolve(auth: AuthContext, jobId: string, id: string, resolved: boolean) {
  const byName = resolved ? await nameOf(pool, auth) : null;
  const problem = await repo.setResolved(pool, auth.companyId, jobId, id, byName);
  if (!problem) throw notFound('Problem');
  return problem;
}
