import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { placeLabel } from '../../lib/addresses.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { Visibility } from '../jobs/jobs.repo.ts';
import type { ListEquipmentInput, UpdateEquipmentInput } from './equipment.schemas.ts';

export interface Equipment {
  id: string;
  customerId: string;
  customerName: string;
  placeId: string | null;
  placeLabel: string | null;
  name: string;
  make: string | null;
  model: string | null;
  serialNumber: string | null;
  location: string | null;
  /** Dates without a time, such as 2027-01-31. */
  installedOn: string | null;
  warrantyUntil: string | null;
  notes: string | null;
  isActive: boolean;
  updatedByName: string;
  updatedAt: Date;
}

const SELECT = `
  SELECT e.id, e.customer_id AS "customerId", c.name AS "customerName", e.place_id AS "placeId",
         CASE WHEN p.id IS NOT NULL THEN ${placeLabel('p')} END AS "placeLabel", e.name, e.make, e.model,
         e.serial_number AS "serialNumber", e.location,
         to_char(e.installed_on, 'YYYY-MM-DD') AS "installedOn",
         to_char(e.warranty_until, 'YYYY-MM-DD') AS "warrantyUntil",
         e.notes, e.is_active AS "isActive", e.updated_by_name AS "updatedByName", e.updated_at AS "updatedAt"
  FROM equipment e JOIN customers c ON c.company_id = e.company_id AND c.id = e.customer_id
  LEFT JOIN customer_places p ON p.company_id = e.company_id AND p.id = e.place_id`;

const UPDATABLE: Record<string, string> = {
  placeId: 'place_id',
  name: 'name',
  make: 'make',
  model: 'model',
  serialNumber: 'serial_number',
  location: 'location',
  installedOn: 'installed_on',
  warrantyUntil: 'warranty_until',
  notes: 'notes',
  isActive: 'is_active',
  updatedByName: 'updated_by_name',
};

/** A customer has their own equipment; a contractor only what is linked to a job of theirs. */
const ownFilter = (as: 'customer' | 'contractor', alias: string, param: string) =>
  as === 'customer'
    ? `${alias}.customer_id IN (SELECT id FROM customers WHERE company_id = $1 AND user_id = ${param})`
    : `${alias}.id IN (SELECT je.equipment_id FROM job_equipment je
         JOIN jobs j ON j.company_id = je.company_id AND j.id = je.job_id
         JOIN contractors k ON k.company_id = j.company_id AND (k.id = j.contractor_id
           OR k.id IN (SELECT w.contractor_id FROM job_crew w WHERE w.company_id = $1 AND w.job_id = j.id))
        WHERE je.company_id = $1 AND k.user_id = ${param})`;

// Filtered in SQL so totals never reveal what is hidden.
export async function list(db: Queryable, companyId: string, q: ListEquipmentInput, vis: Visibility) {
  const where = ['e.company_id = $1'];
  const params: unknown[] = [];
  const add = (value: unknown, sql: (param: string) => string) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  const { own } = vis;
  if (own) add(own.userId, (p) => ownFilter(own.as, 'e', p));
  if (q.customerId) add(q.customerId, (p) => `e.customer_id = ${p}`);
  if (q.jobId) add(q.jobId, (p) => `e.id IN (SELECT equipment_id FROM job_equipment WHERE company_id = $1 AND job_id = ${p})`);
  if (q.placeId) add(q.placeId, (p) => `e.place_id = ${p}`);
  const whereSql = where.join(' AND ');
  const count = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM equipment e WHERE ${whereSql}`,
    params,
  );
  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<Equipment>(
    db,
    companyId,
    `${SELECT} WHERE ${whereSql}
     ORDER BY e.is_active DESC, lower(e.name), e.id LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: count.rows[0]!.n };
}

export async function findById(db: Queryable, companyId: string, id: string, vis: Visibility = {}) {
  const { rows } = await tenantQuery<Equipment>(
    db,
    companyId,
    `${SELECT} WHERE e.company_id = $1 AND e.id = $2 ${vis.own ? `AND ${ownFilter(vis.own.as, 'e', '$3')}` : ''}`,
    vis.own ? [id, vis.own.userId] : [id],
  );
  return rows[0];
}

export async function countOf(db: Queryable, companyId: string, customerId: string): Promise<number> {
  const sql = 'SELECT count(*)::int AS n FROM equipment WHERE company_id = $1 AND customer_id = $2';
  return (await tenantQuery<{ n: number }>(db, companyId, sql, [customerId])).rows[0]!.n;
}

export async function insert(
  db: Queryable,
  companyId: string,
  e: Omit<Equipment, 'id' | 'customerName' | 'placeLabel' | 'isActive' | 'updatedAt'>,
): Promise<string> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO equipment
       (company_id, customer_id, place_id, name, make, model, serial_number, location, installed_on, warranty_until, notes, updated_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [
      e.customerId, e.placeId, e.name, e.make, e.model, e.serialNumber, e.location,
      e.installedOn, e.warrantyUntil, e.notes, e.updatedByName,
    ],
  );
  return rows[0]!.id;
}

export async function update(
  db: Queryable,
  companyId: string,
  id: string,
  input: UpdateEquipmentInput & { updatedByName: string },
  vis: Visibility,
): Promise<boolean> {
  const first = vis.own ? 4 : 3;
  const { clause, values } = buildSet(UPDATABLE, input, first);
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `UPDATE equipment e SET ${clause}
      WHERE e.company_id = $1 AND e.id = $2 ${vis.own ? `AND ${ownFilter(vis.own.as, 'e', '$3')}` : ''}`,
    [id, ...(vis.own ? [vis.own.userId] : []), ...values],
  );
  return rowCount === 1;
}

export async function remove(db: Queryable, companyId: string, id: string): Promise<boolean> {
  return (await tenantQuery(db, companyId, 'DELETE FROM equipment WHERE company_id = $1 AND id = $2', [id])).rowCount === 1;
}

export async function link(db: Queryable, companyId: string, jobId: string, equipmentId: string): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    'INSERT INTO job_equipment (company_id, job_id, equipment_id) VALUES ($1, $2, $3)',
    [jobId, equipmentId],
  );
}

/** For a job that moves to another customer. */
export async function unlinkAll(db: Queryable, companyId: string, jobId: string): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM job_equipment WHERE company_id = $1 AND job_id = $2', [jobId]);
}

/**
 * Links exactly this equipment of the customer to the job, instead of any
 * before. False if some of it is not that customer's; then roll back.
 */
export async function attach(
  db: Queryable,
  companyId: string,
  job: { id: string; customerId: string },
  ids: readonly string[],
): Promise<boolean> {
  await unlinkAll(db, companyId, job.id);
  if (ids.length === 0) return true;
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_equipment (company_id, job_id, equipment_id)
     SELECT company_id, $2::uuid, id FROM equipment WHERE company_id = $1 AND customer_id = $3 AND id = ANY($4::uuid[])`,
    [job.id, job.customerId, ids],
  );
  return rowCount === ids.length;
}

/** For the next visit of a repeating job. What is no longer in use stays behind. */
export async function copyLinks(db: Queryable, companyId: string, fromJobId: string, toJobId: string): Promise<void> {
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_equipment (company_id, job_id, equipment_id)
     SELECT je.company_id, $3::uuid, je.equipment_id
       FROM job_equipment je JOIN equipment e ON e.company_id = je.company_id AND e.id = je.equipment_id
      WHERE je.company_id = $1 AND je.job_id = $2 AND e.is_active`,
    [fromJobId, toJobId],
  );
}
