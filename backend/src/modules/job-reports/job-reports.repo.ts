import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

const MAX_NOTES = 100;

/** The photos shared with the customer, oldest first, so one added later does not move the others. */
export async function sharedPhotos(db: Queryable, companyId: string, jobId: string) {
  const { rows } = await tenantQuery<{ id: string; caption: string | null }>(
    db,
    companyId,
    `SELECT id, caption FROM photos WHERE company_id = $1 AND job_id = $2 AND visible_to_customer ORDER BY created_at, id`,
    [jobId],
  );
  return rows;
}

/** The notes shared with the customer, oldest first. */
export async function sharedNotes(db: Queryable, companyId: string, jobId: string) {
  const { rows } = await tenantQuery<{ body: string; createdAt: Date }>(
    db,
    companyId,
    `SELECT body, created_at AS "createdAt" FROM job_notes
      WHERE company_id = $1 AND job_id = $2 AND visible_to_customer ORDER BY created_at, id LIMIT ${MAX_NOTES}`,
    [jobId],
  );
  return rows;
}

/** Makes this the job's only private link and returns the hash it replaces. The job must be locked. */
export async function setLink(db: Queryable, companyId: string, jobId: string, tokenHash: string): Promise<string | null> {
  const { rows } = await tenantQuery<{ hash: string | null }>(
    db,
    companyId,
    'SELECT report_token_hash AS hash FROM jobs WHERE company_id = $1 AND id = $2',
    [jobId],
  );
  await tenantQuery(db, companyId, 'UPDATE jobs SET report_token_hash = $3 WHERE company_id = $1 AND id = $2', [jobId, tokenHash]);
  return rows[0]?.hash ?? null;
}

/** Puts the previous link back after a failed email, unless the job or its link changed meanwhile. */
export async function restoreLink(db: Queryable, companyId: string, jobId: string, failed: string, previous: string | null) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE jobs SET report_token_hash = $4 WHERE company_id = $1 AND id = $2 AND report_token_hash = $3',
    [jobId, failed, previous],
  );
}

/** Only while the link still works: the job may have been reopened while the email was on its way. */
export async function markEmailed(db: Queryable, companyId: string, jobId: string, tokenHash: string) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE jobs SET report_emailed_at = now() WHERE company_id = $1 AND id = $2 AND report_token_hash = $3',
    [jobId, tokenHash],
  );
}
