import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { CreateNoteInput, ListNotesInput, UpdateNoteInput } from './job-notes.schemas.ts';

interface NoteRow {
  id: string;
  job_id: string;
  author_user_id: string | null;
  author_name: string;
  body: string;
  visible_to_customer: boolean;
  visible_to_contractor: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface JobNote {
  id: string;
  jobId: string;
  authorUserId: string | null;
  authorName: string;
  body: string;
  visibleToCustomer: boolean;
  visibleToContractor: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Who is reading: company staff see every note, others only shared ones. */
export type Audience = 'staff' | 'customer' | 'contractor';

const AUDIENCE_FILTER: Record<Audience, string> = {
  staff: '',
  customer: ' AND visible_to_customer',
  contractor: ' AND visible_to_contractor',
};

const COLUMNS = `id, job_id, author_user_id, author_name, body, visible_to_customer, visible_to_contractor,
  created_at, updated_at`;

const UPDATABLE: Record<string, string> = {
  body: 'body',
  visibleToCustomer: 'visible_to_customer',
  visibleToContractor: 'visible_to_contractor',
};

const toNote = (r: NoteRow): JobNote => ({
  id: r.id,
  jobId: r.job_id,
  authorUserId: r.author_user_id,
  authorName: r.author_name,
  body: r.body,
  visibleToCustomer: r.visible_to_customer,
  visibleToContractor: r.visible_to_contractor,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function list(
  db: Queryable,
  companyId: string,
  jobId: string,
  q: ListNotesInput,
  audience: Audience,
): Promise<{ items: JobNote[]; total: number }> {
  // Filtered in SQL so totals never reveal that hidden notes exist.
  const whereSql = `company_id = $1 AND job_id = $2${AUDIENCE_FILTER[audience]}`;
  const total = (
    await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n FROM job_notes WHERE ${whereSql}`, [
      jobId,
    ])
  ).rows[0]!.n;
  const { rows } = await tenantQuery<NoteRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM job_notes WHERE ${whereSql}
     ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
    [jobId, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toNote), total };
}

export async function insert(
  db: Queryable,
  companyId: string,
  n: CreateNoteInput & { jobId: string; authorUserId: string; authorName: string },
): Promise<JobNote> {
  const { rows } = await tenantQuery<NoteRow>(
    db,
    companyId,
    `INSERT INTO job_notes
       (company_id, job_id, author_user_id, author_name, body, visible_to_customer, visible_to_contractor)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNS}`,
    [n.jobId, n.authorUserId, n.authorName, n.body, n.visibleToCustomer, n.visibleToContractor],
  );
  return toNote(rows[0]!);
}

export async function update(db: Queryable, companyId: string, jobId: string, id: string, input: UpdateNoteInput) {
  const { clause, values } = buildSet(UPDATABLE, input, 4);
  const { rows } = await tenantQuery<NoteRow>(
    db,
    companyId,
    `UPDATE job_notes SET ${clause} WHERE company_id = $1 AND job_id = $2 AND id = $3 RETURNING ${COLUMNS}`,
    [jobId, id, ...values],
  );
  return rows[0] ? toNote(rows[0]) : undefined;
}

export async function remove(db: Queryable, companyId: string, jobId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    'DELETE FROM job_notes WHERE company_id = $1 AND job_id = $2 AND id = $3',
    [jobId, id],
  );
  return result.rowCount === 1;
}
