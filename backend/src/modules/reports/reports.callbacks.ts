import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { ZonedRange } from './reports.schemas.ts';

/**
 * Every job completed in the range that is not a callback itself, with the callbacks it needed
 * since, whenever they were. $1 is the company, $2 the time zone, and $3 and $4 the first and
 * last day. A cancelled callback did not happen.
 */
const DONE = `visits AS (
  SELECT v.callback_of, count(*)::int AS callbacks, COALESCE(sum(v.amount_cents), 0) AS price, COALESCE(sum(c.cost), 0) AS cost
  FROM jobs v
  LEFT JOIN (SELECT job_id, sum(amount_cents) AS cost FROM job_costs WHERE company_id = $1 GROUP BY job_id) c ON c.job_id = v.id
  WHERE v.company_id = $1 AND v.callback_of IS NOT NULL AND v.status <> 'cancelled'
  GROUP BY v.callback_of
), done AS (
  SELECT j.id, j.title, j.customer_id, j.completed_at, j.assigned_employee_id, j.contractor_id,
         COALESCE(v.callbacks, 0) AS callbacks, COALESCE(v.price, 0) AS price, COALESCE(v.cost, 0) AS cost,
         date_trunc('month', j.completed_at AT TIME ZONE $2::text) AS month
  FROM jobs j LEFT JOIN visits v ON v.callback_of = j.id
  WHERE j.company_id = $1 AND j.status = 'completed' AND j.callback_of IS NULL
    AND j.completed_at >= $3::date::timestamp AT TIME ZONE $2::text
    AND j.completed_at < ($4::date + 1)::timestamp AT TIME ZONE $2::text
)`;

const MAX_JOBS = 50;

interface Worker {
  id: string;
  name: string;
  jobs: number;
  /** How many of those needed a callback. */
  calledBack: number;
}

/** How often finished work had to be put right, for whom, and what that cost. */
export async function callbacks({ companyId }: AuthContext, { from, to, timeZone }: ZonedRange) {
  const query = async <T extends object>(sql: string) =>
    (await tenantQuery<T>(pool, companyId, `WITH ${DONE} ${sql}`, [timeZone, from, to])).rows;
  // Everyone on the first job, once, whether they led it or were in the crew.
  const workers = (table: 'employees' | 'contractors', main: 'assigned_employee_id' | 'contractor_id', crew: 'employee_id' | 'contractor_id') =>
    query<Worker>(
      `SELECT p.id, p.name, count(*)::int AS jobs, count(*) FILTER (WHERE each.callbacks > 0)::int AS "calledBack"
       FROM (SELECT id, callbacks, ${main} AS person_id FROM done WHERE ${main} IS NOT NULL
             UNION
             SELECT d.id, d.callbacks, w.${crew} FROM done d JOIN job_crew w ON w.company_id = $1 AND w.job_id = d.id WHERE w.${crew} IS NOT NULL) each
       JOIN ${table} p ON p.company_id = $1 AND p.id = each.person_id
       GROUP BY p.id, p.name HAVING count(*) FILTER (WHERE each.callbacks > 0) > 0
       ORDER BY count(*) FILTER (WHERE each.callbacks > 0) DESC, count(*), p.id`,
    );
  const [totals, months, employees, contractors, jobs] = await Promise.all([
    query<{ jobs: number; calledBack: number; callbacks: number; priceCents: number; costCents: number }>(
      `SELECT count(*)::int AS jobs, count(*) FILTER (WHERE callbacks > 0)::int AS "calledBack", COALESCE(sum(callbacks), 0)::int AS callbacks,
              COALESCE(sum(price), 0)::float8 AS "priceCents", COALESCE(sum(cost), 0)::float8 AS "costCents" FROM done`,
    ),
    query<{ month: string; jobs: number; calledBack: number }>(
      `SELECT to_char(m.month, 'YYYY-MM') AS month, count(d.id)::int AS jobs, count(d.id) FILTER (WHERE d.callbacks > 0)::int AS "calledBack"
       FROM generate_series(date_trunc('month', $3::date::timestamp), $4::date::timestamp, interval '1 month') AS m (month)
       LEFT JOIN done d ON d.month = m.month GROUP BY m.month ORDER BY m.month`,
    ),
    workers('employees', 'assigned_employee_id', 'employee_id'),
    workers('contractors', 'contractor_id', 'contractor_id'),
    query<{ id: string; title: string; customerName: string; completedAt: Date; callbacks: number; costCents: number }>(
      `SELECT d.id, d.title, cu.name AS "customerName", d.completed_at AS "completedAt", d.callbacks, d.cost::float8 AS "costCents"
       FROM done d JOIN customers cu ON cu.company_id = $1 AND cu.id = d.customer_id
       WHERE d.callbacks > 0 ORDER BY d.completed_at DESC, d.id LIMIT ${MAX_JOBS}`,
    ),
  ]);
  return { totals: totals[0]!, months, employees, contractors, jobs };
}
