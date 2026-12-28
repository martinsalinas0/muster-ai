import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { ZonedRange } from './reports.schemas.ts';

// In every query below, $1 is the company, $2 the time zone, and $3 and $4 the first and last day.
const within = (time: string) =>
  `${time} >= $3::date::timestamp AT TIME ZONE $2::text AND ${time} < ($4::date + 1)::timestamp AT TIME ZONE $2::text`;

/** Every completed job once for each person on it, whether they lead it or are in the crew. */
const WORK = `done AS (
  SELECT id, amount_cents, assigned_employee_id, contractor_id FROM jobs
  WHERE company_id = $1 AND status = 'completed' AND ${within('completed_at')}
), work AS (
  SELECT id AS job_id, amount_cents, assigned_employee_id AS employee_id, contractor_id FROM done
  WHERE assigned_employee_id IS NOT NULL OR contractor_id IS NOT NULL
  UNION ALL
  SELECT d.id, d.amount_cents, w.employee_id, w.contractor_id FROM done d JOIN job_crew w ON w.company_id = $1 AND w.job_id = d.id
)`;

interface Worker {
  id: string;
  name: string;
  jobs: number;
  /** The full price of those jobs, not a share of it. */
  priceCents: number;
}

/** The jobs each employee and contractor finished. Two people on one job both get it. */
export async function people({ companyId }: AuthContext, { from, to, timeZone }: ZonedRange) {
  const query = async <T extends object>(sql: string) =>
    (await tenantQuery<T>(pool, companyId, `WITH ${WORK} ${sql}`, [timeZone, from, to])).rows;
  const workers = (table: 'employees' | 'contractors', column: 'employee_id' | 'contractor_id') =>
    query<Worker>(
      `SELECT p.id, p.name, count(*)::int AS jobs, COALESCE(sum(each.amount_cents), 0)::float8 AS "priceCents"
       FROM (SELECT DISTINCT job_id, amount_cents, ${column} AS person_id FROM work WHERE ${column} IS NOT NULL) each
       JOIN ${table} p ON p.company_id = $1 AND p.id = each.person_id
       GROUP BY p.id, p.name ORDER BY count(*) DESC, sum(each.amount_cents) DESC NULLS LAST, p.id`,
    );
  const [totals, employees, contractors] = await Promise.all([
    query<{ jobs: number; priceCents: number; withoutPrice: number; withNobody: number }>(
      `SELECT count(*)::int AS jobs, COALESCE(sum(amount_cents), 0)::float8 AS "priceCents",
              count(*) FILTER (WHERE amount_cents IS NULL)::int AS "withoutPrice",
              count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM work w WHERE w.job_id = done.id))::int AS "withNobody" FROM done`,
    ),
    workers('employees', 'employee_id'),
    workers('contractors', 'contractor_id'),
  ]);
  return { totals: totals[0]!, employees, contractors };
}

const TOP = 10;
const QUIET_DAYS = 90;
const MAX_QUIET = 50;

/** Who was billed the most and who is new in the range, and who has had no work done lately. */
export async function customers({ companyId }: AuthContext, { from, to, timeZone }: ZonedRange) {
  const query = async <T extends object>(sql: string, params: unknown[]) => (await tenantQuery<T>(pool, companyId, sql, params)).rows;
  // Drafts and void invoices were never owed.
  const billed = `SELECT customer_id, count(*)::int AS invoices, sum(total_cents)::float8 AS cents FROM invoices
    WHERE company_id = $1 AND status IN ('sent', 'paid') AND issued_on BETWEEN $2::date AND $3::date GROUP BY customer_id`;
  const [counts, added, best, months, quiet] = await Promise.all([
    query<{ billedCustomers: number; billedCents: number }>(
      `SELECT count(*)::int AS "billedCustomers", COALESCE(sum(cents), 0)::float8 AS "billedCents" FROM (${billed}) b`,
      [from, to],
    ),
    query<{ customers: number; added: number }>(
      `SELECT count(*)::int AS customers, count(*) FILTER (WHERE ${within('created_at')})::int AS added FROM customers WHERE company_id = $1`,
      [timeZone, from, to],
    ),
    query<{ id: string; name: string; invoices: number; billedCents: number }>(
      `SELECT cu.id, cu.name, b.invoices, b.cents AS "billedCents"
       FROM (${billed}) b JOIN customers cu ON cu.company_id = $1 AND cu.id = b.customer_id
       WHERE b.cents > 0 ORDER BY b.cents DESC, cu.id LIMIT ${TOP}`,
      [from, to],
    ),
    query<{ month: string; added: number }>(
      `SELECT to_char(m.month, 'YYYY-MM') AS month, count(cu.id)::int AS added
       FROM generate_series(date_trunc('month', $3::date::timestamp), $4::date::timestamp, interval '1 month') AS m (month)
       LEFT JOIN customers cu ON cu.company_id = $1 AND date_trunc('month', cu.created_at AT TIME ZONE $2::text) = m.month AND ${within('cu.created_at')}
       GROUP BY m.month ORDER BY m.month`,
      [timeZone, from, to],
    ),
    // As of today, whatever the range. Someone with a job coming up has not gone quiet.
    query<{ id: string; name: string; lastJobAt: Date; total: number }>(
      `SELECT cu.id, cu.name, max(j.completed_at) AS "lastJobAt", count(*) OVER ()::int AS total
       FROM customers cu JOIN jobs j ON j.company_id = cu.company_id AND j.customer_id = cu.id
       WHERE cu.company_id = $1 GROUP BY cu.id, cu.name
       HAVING max(j.completed_at) < now() - interval '${QUIET_DAYS} days' AND NOT bool_or(j.status IN ('new', 'scheduled', 'in_progress'))
       ORDER BY max(j.completed_at) DESC, cu.id LIMIT ${MAX_QUIET}`,
      [],
    ),
  ]);
  return {
    totals: { ...added[0]!, ...counts[0]! },
    months,
    best,
    quiet: { days: QUIET_DAYS, total: quiet[0]?.total ?? 0, items: quiet.map(({ total: _, ...customer }) => customer) },
  };
}
