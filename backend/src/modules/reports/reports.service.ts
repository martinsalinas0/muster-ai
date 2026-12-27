import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { ProfitInput } from './reports.schemas.ts';

interface Sums {
  jobs: number;
  priceCents: number;
  costCents: number;
  profitCents: number;
}

/**
 * Every job completed in the range. $1 is the company, $2 the time zone, and
 * $3 and $4 the first and last day.
 */
const DONE = `done AS (
  SELECT j.id, j.title, j.customer_id, cu.name AS customer_name, j.amount_cents AS price,
         COALESCE(c.cost, 0) AS cost, j.amount_cents - COALESCE(c.cost, 0) AS profit, c.cost IS NULL AS no_costs,
         date_trunc('month', j.completed_at AT TIME ZONE $2::text) AS month
  FROM jobs j
  JOIN customers cu ON cu.company_id = j.company_id AND cu.id = j.customer_id
  LEFT JOIN (SELECT job_id, sum(amount_cents) AS cost FROM job_costs WHERE company_id = $1 GROUP BY job_id) c ON c.job_id = j.id
  WHERE j.company_id = $1 AND j.status = 'completed'
    AND j.completed_at >= $3::date::timestamp AT TIME ZONE $2::text
    AND j.completed_at < ($4::date + 1)::timestamp AT TIME ZONE $2::text
)`;

const SUMS = `count(d.id)::int AS jobs, COALESCE(sum(d.price), 0)::float8 AS "priceCents",
  COALESCE(sum(d.cost), 0)::float8 AS "costCents", COALESCE(sum(d.profit), 0)::float8 AS "profitCents"`;

const TOP = 5;

/**
 * What completed jobs made. Like on a job's own page, one without a price has no
 * profit, so it is only counted.
 */
export async function profit({ companyId }: AuthContext, { from, to, timeZone }: ProfitInput) {
  const query = async <T extends object>(sql: string) =>
    (await tenantQuery<T>(pool, companyId, `WITH ${DONE} ${sql}`, [timeZone, from, to])).rows;

  const jobs = (where: string, order: string) =>
    query<Omit<Sums, 'jobs'> & { id: string; title: string; customerName: string }>(
      `SELECT id, title, customer_name AS "customerName", price AS "priceCents", cost::float8 AS "costCents", profit::float8 AS "profitCents"
       FROM done WHERE ${where} ORDER BY profit ${order}, id LIMIT ${TOP}`,
    );
  const customers = (having: string, order: string) =>
    query<Sums & { id: string; name: string }>(
      `SELECT d.customer_id AS id, d.customer_name AS name, ${SUMS} FROM done d WHERE d.price IS NOT NULL
       GROUP BY d.customer_id, d.customer_name HAVING sum(d.profit) ${having} ORDER BY sum(d.profit) ${order}, d.customer_id LIMIT ${TOP}`,
    );

  const [totals, months, bestJobs, worstJobs, bestCustomers, worstCustomers] = await Promise.all([
    query<Sums & { withoutPrice: number; withoutCosts: number }>(
      `SELECT count(d.id) FILTER (WHERE d.price IS NOT NULL)::int AS jobs, COALESCE(sum(d.price), 0)::float8 AS "priceCents",
              COALESCE(sum(d.cost) FILTER (WHERE d.price IS NOT NULL), 0)::float8 AS "costCents",
              COALESCE(sum(d.profit), 0)::float8 AS "profitCents",
              count(d.id) FILTER (WHERE d.price IS NULL)::int AS "withoutPrice",
              count(d.id) FILTER (WHERE d.price IS NOT NULL AND d.no_costs)::int AS "withoutCosts"
       FROM done d`,
    ),
    query<Sums & { month: string }>(
      `SELECT to_char(m.month, 'YYYY-MM') AS month, ${SUMS}
       FROM generate_series(date_trunc('month', $3::date::timestamp), $4::date::timestamp, interval '1 month') AS m (month)
       LEFT JOIN done d ON d.month = m.month AND d.price IS NOT NULL
       GROUP BY m.month ORDER BY m.month`,
    ),
    jobs('profit > 0', 'DESC'),
    jobs('profit < 0', 'ASC'),
    customers('> 0', 'DESC'),
    customers('< 0', 'ASC'),
  ]);
  return { totals: totals[0]!, months, jobs: { best: bestJobs, worst: worstJobs }, customers: { best: bestCustomers, worst: worstCustomers } };
}
