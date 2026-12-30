import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { CreateCostInput, ListCostsInput, UpdateCostInput } from './job-costs.schemas.ts';

export interface JobCost {
  id: string;
  kind: CreateCostInput['kind'];
  description: string | null;
  amountCents: number;
  /** Who is owed it. Null for a cost that is nobody's pay. */
  contractorId: string | null;
  contractorName: string | null;
  /** The day they were paid. */
  paidOn: string | null;
  updatedByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const COLUMNS = `id, kind, description, amount_cents AS "amountCents", contractor_id AS "contractorId",
  (SELECT k.name FROM contractors k WHERE k.company_id = job_costs.company_id AND k.id = job_costs.contractor_id) AS "contractorName",
  paid_on::text AS "paidOn", updated_by_name AS "updatedByName",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

const UPDATABLE = {
  kind: 'kind',
  description: 'description',
  amountCents: 'amount_cents',
  contractorId: 'contractor_id',
  paidOn: 'paid_on',
  updatedByName: 'updated_by_name',
};

/** How many there are and what they add up to, which can be more than 32 bits hold. */
export async function sum(db: Queryable, companyId: string, jobId: string): Promise<{ count: number; costCents: number }> {
  const { rows } = await tenantQuery<{ count: number; costCents: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS count, COALESCE(sum(amount_cents), 0)::float8 AS "costCents"
     FROM job_costs WHERE company_id = $1 AND job_id = $2`,
    [jobId],
  );
  return rows[0]!;
}

export async function list(db: Queryable, companyId: string, jobId: string, q: ListCostsInput): Promise<JobCost[]> {
  const { rows } = await tenantQuery<JobCost>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM job_costs WHERE company_id = $1 AND job_id = $2
     ORDER BY created_at, id LIMIT $3 OFFSET $4`,
    [jobId, q.pageSize, offsetOf(q)],
  );
  return rows;
}

/** Holds the cost, so it is not paid while it changes. */
export async function findForUpdate(db: Queryable, companyId: string, jobId: string, id: string): Promise<JobCost | undefined> {
  const sql = `SELECT ${COLUMNS} FROM job_costs WHERE company_id = $1 AND job_id = $2 AND id = $3 FOR UPDATE`;
  return (await tenantQuery<JobCost>(db, companyId, sql, [jobId, id])).rows[0];
}

export async function insert(
  db: Queryable,
  companyId: string,
  jobId: string,
  c: CreateCostInput & { updatedByName: string },
): Promise<JobCost> {
  const { rows } = await tenantQuery<JobCost>(
    db,
    companyId,
    `INSERT INTO job_costs (company_id, job_id, kind, description, amount_cents, updated_by_name, contractor_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNS}`,
    [jobId, c.kind, c.description ?? null, c.amountCents, c.updatedByName, c.contractorId ?? null],
  );
  return rows[0]!;
}

export async function update(
  db: Queryable,
  companyId: string,
  jobId: string,
  id: string,
  input: UpdateCostInput & { paidOn?: null; updatedByName: string },
): Promise<JobCost | undefined> {
  const { clause, values } = buildSet(UPDATABLE, input, 4);
  const { rows } = await tenantQuery<JobCost>(
    db,
    companyId,
    `UPDATE job_costs SET ${clause} WHERE company_id = $1 AND job_id = $2 AND id = $3 RETURNING ${COLUMNS}`,
    [jobId, id, ...values],
  );
  return rows[0];
}

export async function remove(db: Queryable, companyId: string, jobId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    'DELETE FROM job_costs WHERE company_id = $1 AND job_id = $2 AND id = $3',
    [jobId, id],
  );
  return result.rowCount === 1;
}
