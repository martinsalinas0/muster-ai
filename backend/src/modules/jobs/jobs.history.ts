import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, type Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { forbidden, notFound } from '../../lib/errors.ts';
import { offsetOf, paginated } from '../../lib/pagination.ts';
import { findById, findPeople, type Job } from './jobs.repo.ts';
import type { ListHistoryInput } from './jobs.schemas.ts';

type Action = 'created' | 'repeated' | 'changed' | 'emailed';

/** Times are ISO strings, and people are names. A description is left out: only that it changed is kept. */
export interface Change {
  field: string;
  from: unknown;
  to: unknown;
}

interface Entry {
  id: string;
  byName: string | null;
  action: Action;
  changes: Change[];
  createdAt: Date;
}

const PEOPLE = { customerId: 'customer', assignedEmployeeId: 'employee', contractorId: 'contractor' } as const;
const VALUES = ['status', 'scheduledStart', 'scheduledEnd', 'title', 'serviceAddress', 'amountCents', 'repeat'] as const;

/** What differs between two versions of a job, in words that stay true when people are renamed. */
export async function changesBetween(db: Queryable, companyId: string, before: Job, after: Job): Promise<Change[]> {
  const changes: Change[] = [];
  const crewIds = (job: Job) => job.crew.map(({ id }) => id).join();
  const newCrew = crewIds(before) !== crewIds(after);
  const moved = (Object.keys(PEOPLE) as (keyof typeof PEOPLE)[]).filter((key) => before[key] !== after[key]);
  if (moved.length > 0 || newCrew) {
    const people = await findPeople(db, companyId, [before, after]);
    const name = (id: string | null) => (id ? (people.get(id)?.name ?? null) : null);
    for (const key of moved) changes.push({ field: PEOPLE[key], from: name(before[key]), to: name(after[key]) });
    const names = (job: Job) => job.crew.map(({ id }) => name(id) ?? 'Unknown').join(', ') || null;
    if (newCrew) changes.push({ field: 'crew', from: names(before), to: names(after) });
  }
  if (before.placeId !== after.placeId) {
    changes.push({ field: 'place', from: before.place?.label ?? null, to: after.place?.label ?? null });
  }
  if (before.callbackOfId !== after.callbackOfId) {
    changes.push({ field: 'callbackOf', from: before.callbackOfTitle, to: after.callbackOfTitle });
  }
  for (const field of VALUES) {
    // As JSON, which compares dates and the parts of a repeat by value.
    const [from, to] = [before[field], after[field]].map((value) => JSON.stringify(value));
    if (from !== to) changes.push({ field, from: before[field], to: after[field] });
  }
  if (before.description !== after.description) changes.push({ field: 'description', from: null, to: null });
  return changes;
}

/** Run in the transaction that makes the change. */
export async function record(
  db: Queryable,
  companyId: string,
  jobId: string,
  { byName, action, changes = [] }: { byName: string | null; action: Action; changes?: Change[] },
): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    'INSERT INTO job_changes (company_id, job_id, by_name, action, changes) VALUES ($1, $2, $3, $4, $5::jsonb)',
    [jobId, byName, action, JSON.stringify(changes)],
  );
}

/** For staff only: it names prices and everyone who was ever on the job. */
export async function list(auth: AuthContext, scope: Scope, jobId: string, q: ListHistoryInput) {
  if (scope !== 'all') throw forbidden();
  if (!(await findById(pool, auth.companyId, jobId))) throw notFound('Job');
  const { rows: counted } = await tenantQuery<{ n: number }>(
    pool,
    auth.companyId,
    'SELECT count(*)::int AS n FROM job_changes WHERE company_id = $1 AND job_id = $2',
    [jobId],
  );
  const { rows } = await tenantQuery<Entry>(
    pool,
    auth.companyId,
    `SELECT id, by_name AS "byName", action, changes, created_at AS "createdAt"
     FROM job_changes WHERE company_id = $1 AND job_id = $2
     ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
    [jobId, q.pageSize, offsetOf(q)],
  );
  return paginated(rows, q, counted[0]!.n);
}
