import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import type { JobStatus } from '../jobs/jobs.schemas.ts';
import type { ListPayInput } from './contractor-pay.schemas.ts';

export interface Pay {
  id: string;
  contractorId: string;
  contractorName: string;
  jobId: string;
  jobTitle: string;
  jobStatus: JobStatus;
  completedAt: Date | null;
  customerName: string;
  description: string | null;
  amountCents: number;
  paidOn: string | null;
  /** Whether the contractor is still on the job. */
  isOnJob: boolean;
}

const STATES: Record<ListPayInput['state'], string> = {
  owed: `c.paid_on IS NULL AND j.status = 'completed'`,
  upcoming: `c.paid_on IS NULL AND j.status <> 'completed'`,
  paid: 'c.paid_on IS NOT NULL',
};
const ORDER: Record<ListPayInput['state'], string> = {
  owed: 'j.completed_at, c.id',
  upcoming: 'COALESCE(j.scheduled_start, j.scheduled_end) NULLS LAST, c.id',
  paid: 'c.paid_on DESC, c.id',
};

/** What contractors are owed or were paid, with what it adds up to over every page. */
export async function list(
  db: Queryable,
  companyId: string,
  q: ListPayInput,
  own?: { userId: string },
): Promise<{ items: Pay[]; total: number; totalCents: number }> {
  const where = [`c.company_id = $1 AND ${STATES[q.state]}`];
  const params: unknown[] = [];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length + 1}`;
  };
  if (own) where.push(`k.user_id = ${param(own.userId)}`);
  if (q.contractorId) where.push(`k.id = ${param(q.contractorId)}`);
  if (q.from) where.push(`c.paid_on >= ${param(q.from)}::date`);
  if (q.to) where.push(`c.paid_on <= ${param(q.to)}::date`);
  // Joining the contractor leaves out costs that name nobody.
  const tail = `FROM job_costs c
    JOIN contractors k ON k.company_id = c.company_id AND k.id = c.contractor_id
    JOIN jobs j ON j.company_id = c.company_id AND j.id = c.job_id
    JOIN customers cu ON cu.company_id = j.company_id AND cu.id = j.customer_id
    WHERE ${where.join(' AND ')}`;
  const sums = await tenantQuery<{ total: number; totalCents: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS total, COALESCE(sum(c.amount_cents), 0)::float8 AS "totalCents" ${tail}`,
    params,
  );
  const { rows } = await tenantQuery<Pay>(
    db,
    companyId,
    `SELECT c.id, k.id AS "contractorId", k.name AS "contractorName", j.id AS "jobId", j.title AS "jobTitle", j.status AS "jobStatus",
            j.completed_at AS "completedAt", cu.name AS "customerName", c.description, c.amount_cents AS "amountCents", c.paid_on::text AS "paidOn",
            (COALESCE(j.contractor_id = k.id, false)
              OR EXISTS (SELECT 1 FROM job_crew w WHERE w.company_id = $1 AND w.job_id = j.id AND w.contractor_id = k.id)) AS "isOnJob"
     ${tail} ORDER BY ${ORDER[q.state]} LIMIT ${param(q.pageSize)} OFFSET ${param(offsetOf(q))}`,
    params,
  );
  return { items: rows, ...sums.rows[0]! };
}

/** Holds these until the transaction ends. What names no contractor is not pay, and is left out. */
export async function lock(db: Queryable, companyId: string, ids: readonly string[]) {
  const { rows } = await tenantQuery<{ id: string; isPaid: boolean }>(
    db,
    companyId,
    `SELECT id, paid_on IS NOT NULL AS "isPaid" FROM job_costs
     WHERE company_id = $1 AND id = ANY($2::uuid[]) AND contractor_id IS NOT NULL ORDER BY id FOR UPDATE`,
    [ids],
  );
  return rows;
}

export async function setPaid(db: Queryable, companyId: string, ids: readonly string[], paidOn: string | null, byName: string): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    'UPDATE job_costs SET paid_on = $3::date, updated_by_name = $4 WHERE company_id = $1 AND id = ANY($2::uuid[])',
    [ids, paidOn, byName],
  );
}

/** Whether a contractor was paid for this job, which deleting the job would forget. */
export async function wasPaidOn(db: Queryable, companyId: string, jobId: string): Promise<boolean> {
  const sql = 'SELECT 1 FROM job_costs WHERE company_id = $1 AND job_id = $2 AND contractor_id IS NOT NULL AND paid_on IS NOT NULL LIMIT 1';
  return (await tenantQuery(db, companyId, sql, [jobId])).rowCount === 1;
}

export async function isOwed(db: Queryable, companyId: string, contractorId: string): Promise<boolean> {
  const sql = 'SELECT 1 FROM job_costs WHERE company_id = $1 AND contractor_id = $2 AND paid_on IS NULL LIMIT 1';
  return (await tenantQuery(db, companyId, sql, [contractorId])).rowCount === 1;
}
