import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { offsetOf } from '../../lib/pagination.ts';
import type { CreateDaysOffInput, ListDaysOffInput } from './days-off.schemas.ts';

export interface DaysOff {
  id: string;
  employeeId: string | null;
  contractorId: string | null;
  personName: string;
  /** Dates without a time, such as 2027-01-31. Both days are included. */
  startsOn: string;
  endsOn: string;
}

const COLUMNS = `d.id, d.employee_id AS "employeeId", d.contractor_id AS "contractorId", COALESCE(e.name, k.name) AS "personName",
  d.starts_on::text AS "startsOn", d.ends_on::text AS "endsOn"`;
const FROM = `FROM days_off d
  LEFT JOIN employees e ON e.company_id = d.company_id AND e.id = d.employee_id
  LEFT JOIN contractors k ON k.company_id = d.company_id AND k.id = d.contractor_id`;

export async function list(
  db: Queryable,
  companyId: string,
  q: ListDaysOffInput,
): Promise<{ items: DaysOff[]; total: number }> {
  const where = ['d.company_id = $1'];
  const params: unknown[] = [];
  const add = (value: unknown, sql: (param: string) => string) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  if (q.from) add(q.from, (p) => `d.ends_on >= ${p}::date`);
  if (q.to) add(q.to, (p) => `d.starts_on <= ${p}::date`);
  if (q.employeeId) add(q.employeeId, (p) => `d.employee_id = ${p}`);
  if (q.contractorId) add(q.contractorId, (p) => `d.contractor_id = ${p}`);
  // Someone deactivated gets no jobs anyway. Their own page still shows it.
  if (!q.employeeId && !q.contractorId) where.push('COALESCE(e.is_active, k.is_active)');
  const tail = `${FROM} WHERE ${where.join(' AND ')}`;

  const total = (await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n ${tail}`, params)).rows[0]!.n;
  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<DaysOff>(
    db,
    companyId,
    `SELECT ${COLUMNS} ${tail} ORDER BY d.starts_on, d.id LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total };
}

export async function insert(db: Queryable, companyId: string, d: CreateDaysOffInput): Promise<DaysOff> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO days_off (company_id, employee_id, contractor_id, starts_on, ends_on)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [d.employeeId ?? null, d.contractorId ?? null, d.startsOn, d.endsOn],
  );
  const found = await tenantQuery<DaysOff>(db, companyId, `SELECT ${COLUMNS} ${FROM} WHERE d.company_id = $1 AND d.id = $2`, [
    rows[0]!.id,
  ]);
  return found.rows[0]!;
}

export async function remove(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(db, companyId, 'DELETE FROM days_off WHERE company_id = $1 AND id = $2', [id]);
  return result.rowCount === 1;
}
