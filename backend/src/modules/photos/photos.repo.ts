import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { ListPhotosInput, UpdatePhotoInput } from './photos.schemas.ts';

interface PhotoRow {
  id: string;
  job_id: string | null;
  visible_to_customer: boolean;
  caption: string | null;
  uploaded_by_user_id: string | null;
  uploaded_by_name: string;
  created_at: Date;
}

export interface Photo {
  id: string;
  /** Null for a photo in a customer's profile. */
  jobId: string | null;
  visibleToCustomer: boolean;
  caption: string | null;
  uploadedByUserId: string | null;
  uploadedByName: string;
  createdAt: Date;
}

const COLUMNS = 'id, job_id, visible_to_customer, caption, uploaded_by_user_id, uploaded_by_name, created_at';

const UPDATABLE: Record<string, string> = { caption: 'caption', visibleToCustomer: 'visible_to_customer' };

const toPhoto = (r: PhotoRow): Photo => ({
  id: r.id,
  jobId: r.job_id,
  visibleToCustomer: r.visible_to_customer,
  caption: r.caption,
  uploadedByUserId: r.uploaded_by_user_id,
  uploadedByName: r.uploaded_by_name,
  createdAt: r.created_at,
});

/**
 * Which photos: those in a customer's profile, those taken on a job, or those a
 * reader of the job sees. For its customer, that is only what was shared with
 * them, never a profile photo; for workers, also the attached profile photos.
 */
export type Place =
  | { in: 'profile'; id: string }
  | { in: 'job'; id: string }
  | { in: 'jobForWorkers'; id: string }
  | { in: 'jobForCustomer'; id: string };

// $2 is the id of the customer or job. Filtered in SQL so totals never reveal hidden photos.
const PLACE_FILTER: Record<Place['in'], string> = {
  profile: 'customer_id = $2',
  job: 'job_id = $2',
  jobForWorkers:
    '(job_id = $2 OR id IN (SELECT photo_id FROM job_profile_photos WHERE company_id = $1 AND job_id = $2))',
  jobForCustomer: 'job_id = $2 AND visible_to_customer',
};

const whereSql = (place: Place) => `company_id = $1 AND ${PLACE_FILTER[place.in]}`;

export async function count(db: Queryable, companyId: string, place: Place): Promise<number> {
  const sql = `SELECT count(*)::int AS n FROM photos WHERE ${whereSql(place)}`;
  return (await tenantQuery<{ n: number }>(db, companyId, sql, [place.id])).rows[0]!.n;
}

export async function list(db: Queryable, companyId: string, place: Place, q: ListPhotosInput) {
  const total = await count(db, companyId, place);
  const { rows } = await tenantQuery<PhotoRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM photos WHERE ${whereSql(place)} ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
    [place.id, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toPhoto), total };
}

export async function exists(db: Queryable, companyId: string, place: Place, id: string): Promise<boolean> {
  const sql = `SELECT 1 FROM photos WHERE ${whereSql(place)} AND id = $3`;
  return (await tenantQuery(db, companyId, sql, [place.id, id])).rowCount === 1;
}

export async function insert(
  db: Queryable,
  companyId: string,
  p: {
    id: string;
    customerId: string | null;
    jobId: string | null;
    visibleToCustomer: boolean;
    uploadedByUserId: string;
    uploadedByName: string;
  },
): Promise<Photo> {
  const { rows } = await tenantQuery<PhotoRow>(
    db,
    companyId,
    `INSERT INTO photos
       (company_id, id, customer_id, job_id, visible_to_customer, uploaded_by_user_id, uploaded_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNS}`,
    [p.id, p.customerId, p.jobId, p.visibleToCustomer, p.uploadedByUserId, p.uploadedByName],
  );
  return toPhoto(rows[0]!);
}

/** With `onlyBy`, changes the photo only if that user added it. */
export async function update(
  db: Queryable,
  companyId: string,
  place: Place,
  id: string,
  input: UpdatePhotoInput,
  onlyBy: string | null,
): Promise<Photo | undefined> {
  const { clause, values } = buildSet(UPDATABLE, input, 5);
  const { rows } = await tenantQuery<PhotoRow>(
    db,
    companyId,
    `UPDATE photos SET ${clause}
     WHERE ${whereSql(place)} AND id = $3 AND ($4::uuid IS NULL OR uploaded_by_user_id = $4) RETURNING ${COLUMNS}`,
    [place.id, id, onlyBy, ...values],
  );
  return rows[0] ? toPhoto(rows[0]) : undefined;
}

export async function remove(db: Queryable, companyId: string, place: Place, id: string, onlyBy: string | null) {
  const result = await tenantQuery(
    db,
    companyId,
    `DELETE FROM photos
     WHERE ${whereSql(place)} AND id = $3 AND ($4::uuid IS NULL OR uploaded_by_user_id = $4)`,
    [place.id, id, onlyBy],
  );
  return result.rowCount === 1;
}

/** Every photo that goes when the customer or job is deleted. */
export async function idsIn(db: Queryable, companyId: string, place: Place): Promise<string[]> {
  const sql = `SELECT id FROM photos WHERE ${whereSql(place)}`;
  return (await tenantQuery<{ id: string }>(db, companyId, sql, [place.id])).rows.map((r) => r.id);
}

/**
 * Attaches exactly these photos of the customer's profile to the job, instead of
 * any before. False if one is not in that profile; then roll back.
 */
export async function attach(
  db: Queryable,
  companyId: string,
  job: { id: string; customerId: string },
  photoIds: readonly string[],
): Promise<boolean> {
  await tenantQuery(db, companyId, 'DELETE FROM job_profile_photos WHERE company_id = $1 AND job_id = $2', [job.id]);
  if (photoIds.length === 0) return true;
  const result = await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_profile_photos (company_id, job_id, photo_id)
     SELECT company_id, $2::uuid, id FROM photos WHERE company_id = $1 AND customer_id = $3 AND id = ANY($4::uuid[])`,
    [job.id, job.customerId, photoIds],
  );
  return result.rowCount === photoIds.length;
}

/** For a job that moves to another customer, who must not see what the first one could. */
export async function hideFromNewCustomer(db: Queryable, companyId: string, jobId: string): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM job_profile_photos WHERE company_id = $1 AND job_id = $2', [jobId]);
  await tenantQuery(
    db,
    companyId,
    'UPDATE photos SET visible_to_customer = false WHERE company_id = $1 AND job_id = $2 AND visible_to_customer',
    [jobId],
  );
}
