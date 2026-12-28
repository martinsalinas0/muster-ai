import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { CreateSupplyInput, ListOnJobInput, ListSuppliesInput, UpdateSupplyInput } from './supplies.schemas.ts';

export interface Supply {
  id: string;
  jobId: string;
  name: string;
  quantity: number;
  /** Null while it still has to be bought or packed. */
  gotAt: Date | null;
  gotByName: string | null;
}

export interface SupplyOfJob extends Supply {
  jobTitle: string;
  customerName: string;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
}

const columns = (s: string) =>
  `${s}.id, ${s}.job_id AS "jobId", ${s}.name, ${s}.quantity, ${s}.got_at AS "gotAt", ${s}.got_by_name AS "gotByName"`;
const COLUMNS = columns('job_supplies');

export async function countOnJob(db: Queryable, companyId: string, jobId: string): Promise<number> {
  const sql = 'SELECT count(*)::int AS n FROM job_supplies WHERE company_id = $1 AND job_id = $2';
  return (await tenantQuery<{ n: number }>(db, companyId, sql, [jobId])).rows[0]!.n;
}

export async function listOnJob(db: Queryable, companyId: string, jobId: string, q: ListOnJobInput) {
  const { rows } = await tenantQuery<Supply>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM job_supplies WHERE company_id = $1 AND job_id = $2 ORDER BY created_at, id LIMIT $3 OFFSET $4`,
    [jobId, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: await countOnJob(db, companyId, jobId) };
}

/** What the jobs that are not over need, the earliest job first. */
export async function listOpen(db: Queryable, companyId: string, q: ListSuppliesInput) {
  const where = [`s.company_id = $1 AND j.status IN ('new', 'scheduled', 'in_progress')`];
  const params: unknown[] = [];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length + 1}`;
  };
  if (q.from || q.to) {
    const zone = `${param(q.timeZone)}::text`;
    // A job with only one of its two times counts as being at that time.
    if (q.from) where.push(`COALESCE(j.scheduled_end, j.scheduled_start) >= (${param(q.from)}::date::timestamp AT TIME ZONE ${zone})`);
    if (q.to) where.push(`COALESCE(j.scheduled_start, j.scheduled_end) < ((${param(q.to)}::date + 1)::timestamp AT TIME ZONE ${zone})`);
  }
  if (q.hasDate !== undefined) where.push(`COALESCE(j.scheduled_start, j.scheduled_end) IS ${q.hasDate ? 'NOT ' : ''}NULL`);
  const tail = `FROM job_supplies s
    JOIN jobs j ON j.company_id = s.company_id AND j.id = s.job_id
    JOIN customers c ON c.company_id = j.company_id AND c.id = j.customer_id
    WHERE ${where.join(' AND ')}`;
  const total = (await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n ${tail}`, params)).rows[0]!.n;
  const { rows } = await tenantQuery<SupplyOfJob>(
    db,
    companyId,
    `SELECT ${columns('s')}, j.title AS "jobTitle", c.name AS "customerName",
            j.scheduled_start AS "scheduledStart", j.scheduled_end AS "scheduledEnd"
     ${tail} ORDER BY COALESCE(j.scheduled_start, j.scheduled_end) NULLS LAST, j.id, s.created_at, s.id
     LIMIT ${param(q.pageSize)} OFFSET ${param(offsetOf(q))}`,
    params,
  );
  return { items: rows, total };
}

export async function insert(db: Queryable, companyId: string, jobId: string, s: CreateSupplyInput): Promise<Supply> {
  const { rows } = await tenantQuery<Supply>(
    db,
    companyId,
    `INSERT INTO job_supplies (company_id, job_id, name, quantity) VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
    [jobId, s.name, s.quantity],
  );
  return rows[0]!;
}

export async function update(db: Queryable, companyId: string, jobId: string, id: string, input: UpdateSupplyInput) {
  const { clause, values } = buildSet({ name: 'name', quantity: 'quantity' }, input, 4);
  const { rows } = await tenantQuery<Supply>(
    db,
    companyId,
    `UPDATE job_supplies SET ${clause} WHERE company_id = $1 AND job_id = $2 AND id = $3 RETURNING ${COLUMNS}`,
    [jobId, id, ...values],
  );
  return rows[0];
}

/** Ticks them, or unticks them without a name. One already ticked keeps who did it first. Returns how many there were. */
export async function setGot(db: Queryable, companyId: string, ids: readonly string[], byName: string | null): Promise<number> {
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `UPDATE job_supplies
        SET got_at = CASE WHEN $3::text IS NOT NULL THEN COALESCE(got_at, now()) END,
            got_by_name = CASE WHEN $3::text IS NOT NULL THEN COALESCE(got_by_name, $3) END
      WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [ids, byName],
  );
  return rowCount ?? 0;
}

export async function remove(db: Queryable, companyId: string, jobId: string, id: string): Promise<boolean> {
  const sql = 'DELETE FROM job_supplies WHERE company_id = $1 AND job_id = $2 AND id = $3';
  return (await tenantQuery(db, companyId, sql, [jobId, id])).rowCount === 1;
}

/** For the next visit of a repeating job: the same things, none of them ticked. */
export async function copySupplies(db: Queryable, companyId: string, fromJobId: string, toJobId: string): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_supplies (company_id, job_id, name, quantity, created_at)
     SELECT company_id, $3::uuid, name, quantity, created_at FROM job_supplies WHERE company_id = $1 AND job_id = $2`,
    [fromJobId, toJobId],
  );
}
