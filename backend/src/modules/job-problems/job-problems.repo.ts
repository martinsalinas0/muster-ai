import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import type { ListProblemsInput } from './job-problems.schemas.ts';

export interface JobProblem {
  id: string;
  jobId: string;
  body: string;
  reportedByName: string;
  createdAt: Date;
  resolvedAt: Date | null;
  resolvedByName: string | null;
}

const COLUMNS = `id, job_id AS "jobId", body, reported_by_name AS "reportedByName", created_at AS "createdAt",
  resolved_at AS "resolvedAt", resolved_by_name AS "resolvedByName"`;

/** The problems of a job, those not sorted first. With a user, only the ones they reported. */
export async function list(db: Queryable, companyId: string, jobId: string, q: ListProblemsInput, reportedBy: string | null) {
  // Filtered in SQL so totals never reveal what others reported.
  const where = 'company_id = $1 AND job_id = $2 AND ($3::uuid IS NULL OR reported_by_user_id = $3)';
  const counted = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM job_problems WHERE ${where}`,
    [jobId, reportedBy],
  );
  const { rows } = await tenantQuery<JobProblem>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM job_problems WHERE ${where}
     ORDER BY resolved_at IS NOT NULL, created_at DESC, id DESC LIMIT $4 OFFSET $5`,
    [jobId, reportedBy, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: counted.rows[0]!.n };
}

export async function countOpen(db: Queryable, companyId: string, jobId: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    'SELECT count(*)::int AS n FROM job_problems WHERE company_id = $1 AND job_id = $2 AND resolved_at IS NULL',
    [jobId],
  );
  return rows[0]!.n;
}

export async function insert(
  db: Queryable,
  companyId: string,
  p: { jobId: string; body: string; userId: string; userName: string },
): Promise<JobProblem> {
  const { rows } = await tenantQuery<JobProblem>(
    db,
    companyId,
    `INSERT INTO job_problems (company_id, job_id, body, reported_by_user_id, reported_by_name)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
    [p.jobId, p.body, p.userId, p.userName],
  );
  return rows[0]!;
}

/** Marks a problem as sorted, or as open again without a name. Keeps who sorted it first. */
export async function setResolved(db: Queryable, companyId: string, jobId: string, id: string, byName: string | null) {
  const { rows } = await tenantQuery<JobProblem>(
    db,
    companyId,
    `UPDATE job_problems
        SET resolved_at = CASE WHEN $4::text IS NOT NULL THEN COALESCE(resolved_at, now()) END,
            resolved_by_name = CASE WHEN $4::text IS NOT NULL THEN COALESCE(resolved_by_name, $4) END
      WHERE company_id = $1 AND job_id = $2 AND id = $3 RETURNING ${COLUMNS}`,
    [jobId, id, byName],
  );
  return rows[0];
}

/** Notes that the office is about to be emailed. False when the daily limit is reached. */
export async function markNotified(db: Queryable, companyId: string, id: string, maxPerDay: number): Promise<boolean> {
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `UPDATE job_problems SET notified_at = now()
      WHERE company_id = $1 AND id = $2
        AND (SELECT count(*) FROM job_problems
              WHERE company_id = $1 AND notified_at > now() - interval '1 day') < $3`,
    [id, maxPerDay],
  );
  return rowCount === 1;
}
