import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { ListEmployeesInput, UpdateEmployeeInput } from './employees.schemas.ts';

/** An admin is an employee with more rights. Kept on the login. */
export type EmployeeRole = 'employee' | 'admin';

interface EmployeeRow {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string | null;
  name: string;
  email: string;
  role: EmployeeRole;
  phone: string | null;
  job_title: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Employee {
  id: string;
  userId: string;
  firstName: string;
  /** Only missing for someone added with a single name before the two were separate. */
  lastName: string | null;
  name: string;
  /** The login email, stored on the linked user. */
  email: string;
  role: EmployeeRole;
  phone: string | null;
  jobTitle: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const COLUMNS = `e.id, e.user_id, e.first_name, e.last_name, e.name, u.email, u.role, e.phone, e.job_title, e.is_active, e.created_at, e.updated_at`;
const FROM = 'employees e JOIN users u ON u.company_id = e.company_id AND u.id = e.user_id';

const UPDATABLE: Record<string, string> = {
  firstName: 'first_name',
  lastName: 'last_name',
  phone: 'phone',
  jobTitle: 'job_title',
  isActive: 'is_active',
};

const toEmployee = (r: EmployeeRow): Employee => ({
  id: r.id,
  userId: r.user_id,
  firstName: r.first_name,
  lastName: r.last_name,
  name: r.name,
  email: r.email,
  role: r.role,
  phone: r.phone,
  jobTitle: r.job_title,
  isActive: r.is_active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function list(
  db: Queryable,
  companyId: string,
  q: ListEmployeesInput,
): Promise<{ items: Employee[]; total: number }> {
  const where = ['e.company_id = $1'];
  const params: unknown[] = [];
  if (q.isActive !== undefined) {
    params.push(q.isActive);
    where.push(`e.is_active = $${params.length + 1}`);
  }
  if (q.search) {
    params.push(likePattern(q.search));
    const p = `$${params.length + 1}`;
    where.push(`(e.name ILIKE ${p} OR u.email ILIKE ${p} OR e.phone ILIKE ${p} OR e.job_title ILIKE ${p})`);
  }
  const whereSql = where.join(' AND ');

  const total = (
    await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n FROM ${FROM} WHERE ${whereSql}`, params)
  ).rows[0]!.n;

  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<EmployeeRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM ${FROM} WHERE ${whereSql}
     ORDER BY e.created_at DESC, e.id DESC LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toEmployee), total };
}

export async function findById(db: Queryable, companyId: string, id: string): Promise<Employee | undefined> {
  const { rows } = await tenantQuery<EmployeeRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM ${FROM} WHERE e.company_id = $1 AND e.id = $2`,
    [id],
  );
  return rows[0] ? toEmployee(rows[0]) : undefined;
}

/** Inserts the employee and returns its id. */
export async function insert(
  db: Queryable,
  companyId: string,
  e: { userId: string; firstName: string; lastName: string; phone: string | null; jobTitle: string | null },
): Promise<string> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO employees (company_id, user_id, first_name, last_name, phone, job_title)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [e.userId, e.firstName, e.lastName, e.phone, e.jobTitle],
  );
  return rows[0]!.id;
}

/** Returns false if the employee does not exist in the company. */
export async function update(
  db: Queryable,
  companyId: string,
  id: string,
  input: UpdateEmployeeInput,
): Promise<boolean> {
  const { clause, values } = buildSet(UPDATABLE, input, 3);
  const result = await tenantQuery(
    db,
    companyId,
    `UPDATE employees SET ${clause} WHERE company_id = $1 AND id = $2`,
    [id, ...values],
  );
  return result.rowCount === 1;
}

/** Deletes the employee and returns its linked user id. */
export async function remove(db: Queryable, companyId: string, id: string) {
  const { rows } = await tenantQuery<{ user_id: string }>(
    db,
    companyId,
    'DELETE FROM employees WHERE company_id = $1 AND id = $2 RETURNING user_id',
    [id],
  );
  return rows[0];
}
