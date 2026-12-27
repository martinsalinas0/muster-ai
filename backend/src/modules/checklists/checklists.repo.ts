import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { CreateChecklistInput, ListInput, UpdateChecklistInput } from './checklists.schemas.ts';

export interface Checklist {
  id: string;
  name: string;
  items: string[];
}

/** A step on a job. */
export interface Step {
  id: string;
  text: string;
  doneAt: Date | null;
  doneByName: string | null;
}

/** Unique index behind the rule that a name is used once. */
export const NAME_CONSTRAINT = 'checklists_company_name_key';

const COLUMNS = 'id, name, items';
const STEP = 'id, text, done_at AS "doneAt", done_by_name AS "doneByName"';

export async function list(db: Queryable, companyId: string, q: ListInput) {
  const count = await tenantQuery<{ n: number }>(
    db,
    companyId,
    'SELECT count(*)::int AS n FROM checklists WHERE company_id = $1',
  );
  const { rows } = await tenantQuery<Checklist>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM checklists WHERE company_id = $1 ORDER BY lower(name), id LIMIT $2 OFFSET $3`,
    [q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: count.rows[0]!.n };
}

export async function findById(db: Queryable, companyId: string, id: string): Promise<Checklist | undefined> {
  const sql = `SELECT ${COLUMNS} FROM checklists WHERE company_id = $1 AND id = $2`;
  return (await tenantQuery<Checklist>(db, companyId, sql, [id])).rows[0];
}

export async function insert(db: Queryable, companyId: string, c: CreateChecklistInput): Promise<Checklist> {
  const sql = `INSERT INTO checklists (company_id, name, items) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`;
  return (await tenantQuery<Checklist>(db, companyId, sql, [c.name, c.items])).rows[0]!;
}

export async function update(db: Queryable, companyId: string, id: string, input: UpdateChecklistInput) {
  const { clause, values } = buildSet({ name: 'name', items: 'items' }, input, 3);
  const { rows } = await tenantQuery<Checklist>(
    db,
    companyId,
    `UPDATE checklists SET ${clause} WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, ...values],
  );
  return rows[0];
}

export async function remove(db: Queryable, companyId: string, id: string): Promise<boolean> {
  return (await tenantQuery(db, companyId, 'DELETE FROM checklists WHERE company_id = $1 AND id = $2', [id])).rowCount === 1;
}

export async function countSteps(db: Queryable, companyId: string, jobId: string): Promise<number> {
  const sql = 'SELECT count(*)::int AS n FROM job_checklist_items WHERE company_id = $1 AND job_id = $2';
  return (await tenantQuery<{ n: number }>(db, companyId, sql, [jobId])).rows[0]!.n;
}

export async function listSteps(db: Queryable, companyId: string, jobId: string, q: ListInput) {
  const { rows } = await tenantQuery<Step>(
    db,
    companyId,
    `SELECT ${STEP} FROM job_checklist_items WHERE company_id = $1 AND job_id = $2
     ORDER BY position LIMIT $3 OFFSET $4`,
    [jobId, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: await countSteps(db, companyId, jobId) };
}

/** Adds steps after the ones a job has. Lock the job first, so that no two get the same place. */
export async function addSteps(db: Queryable, companyId: string, jobId: string, texts: readonly string[]): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_checklist_items (company_id, job_id, position, text)
     SELECT $1, $2,
            t.n + (SELECT COALESCE(max(position), 0) FROM job_checklist_items WHERE company_id = $1 AND job_id = $2),
            t.text
       FROM unnest($3::text[]) WITH ORDINALITY AS t(text, n)`,
    [jobId, texts],
  );
}

/** Ticks a step, or unticks it without `by`. One already ticked keeps who did it first. */
export async function setDone(
  db: Queryable,
  companyId: string,
  jobId: string,
  id: string,
  by: { id: string; name: string } | null,
): Promise<Step | undefined> {
  const { rows } = await tenantQuery<Step>(
    db,
    companyId,
    by
      ? `UPDATE job_checklist_items
            SET done_at = COALESCE(done_at, now()),
                done_by_user_id = CASE WHEN done_at IS NULL THEN $4::uuid ELSE done_by_user_id END,
                done_by_name = COALESCE(done_by_name, $5)
          WHERE company_id = $1 AND job_id = $2 AND id = $3 RETURNING ${STEP}`
      : `UPDATE job_checklist_items SET done_at = NULL, done_by_user_id = NULL, done_by_name = NULL
          WHERE company_id = $1 AND job_id = $2 AND id = $3 RETURNING ${STEP}`,
    by ? [jobId, id, by.id, by.name] : [jobId, id],
  );
  return rows[0];
}

export async function removeStep(db: Queryable, companyId: string, jobId: string, id: string): Promise<boolean> {
  const sql = 'DELETE FROM job_checklist_items WHERE company_id = $1 AND job_id = $2 AND id = $3';
  return (await tenantQuery(db, companyId, sql, [jobId, id])).rowCount === 1;
}

/** For the next visit of a repeating job: the same steps, none of them ticked. */
export async function copySteps(db: Queryable, companyId: string, fromJobId: string, toJobId: string): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_checklist_items (company_id, job_id, position, text)
     SELECT company_id, $3::uuid, position, text FROM job_checklist_items WHERE company_id = $1 AND job_id = $2`,
    [fromJobId, toJobId],
  );
}
