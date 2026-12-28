import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

export interface Driver {
  kind: 'employee' | 'contractor';
  id: string;
}

export async function findContractorOf(db: Queryable, companyId: string, userId: string): Promise<string | undefined> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    'SELECT id FROM contractors WHERE company_id = $1 AND user_id = $2',
    [userId],
  );
  return rows[0]?.id;
}

/** The saved order, which may still hold jobs that have moved. */
export async function savedOrder(db: Queryable, companyId: string, driver: Driver, day: string): Promise<string[]> {
  const { rows } = await tenantQuery<{ jobId: string }>(
    db,
    companyId,
    `SELECT job_id AS "jobId" FROM route_stops
      WHERE company_id = $1 AND ${driver.kind}_id = $2 AND day = $3::date ORDER BY position`,
    [driver.id, day],
  );
  return rows.map(({ jobId }) => jobId);
}

/** Replaces the saved order. Call it in a transaction, after locking the driver. */
export async function saveOrder(db: Queryable, companyId: string, driver: Driver, day: string, jobIds: string[]) {
  await tenantQuery(
    db,
    companyId,
    `DELETE FROM route_stops WHERE company_id = $1 AND ${driver.kind}_id = $2 AND day = $3::date`,
    [driver.id, day],
  );
  if (jobIds.length === 0) return;
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO route_stops (company_id, ${driver.kind}_id, day, job_id, position)
     SELECT $1, $2, $3::date, s.job_id, s.position FROM unnest($4::uuid[]) WITH ORDINALITY AS s(job_id, position)`,
    [driver.id, day, jobIds],
  );
}

/** Locks the driver, so two changes at once save one after the other. False when there is no such person. */
export async function lockDriver(db: Queryable, companyId: string, { kind, id }: Driver): Promise<boolean> {
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `SELECT id FROM ${kind}s WHERE company_id = $1 AND id = $2 FOR UPDATE`,
    [id],
  );
  return rowCount === 1;
}
