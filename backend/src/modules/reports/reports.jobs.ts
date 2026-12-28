import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { ZonedRange } from './reports.schemas.ts';

/**
 * One row for each time a job was added, completed, or cancelled in the range. $1 is the company,
 * $2 the time zone, and $3 and $4 the first and last day. When a job was cancelled is only in its
 * history; for one from before the history existed, it is the last time the job changed.
 */
const EVENTS = `all_events AS (
  SELECT 'added' AS kind, created_at AS at, NULL::float8 AS days FROM jobs WHERE company_id = $1
  UNION ALL
  SELECT 'completed', completed_at, extract(epoch FROM completed_at - created_at)::float8 / 86400
  FROM jobs WHERE company_id = $1 AND status = 'completed' AND completed_at IS NOT NULL
  UNION ALL
  SELECT 'cancelled', COALESCE(
    (SELECT max(h.created_at) FROM job_changes h
     WHERE h.company_id = $1 AND h.job_id = j.id AND h.changes @> '[{"field": "status", "to": "cancelled"}]'), j.updated_at), NULL
  FROM jobs j WHERE j.company_id = $1 AND j.status = 'cancelled'
), events AS (
  SELECT kind, days, date_trunc('month', at AT TIME ZONE $2::text) AS month FROM all_events
  WHERE at >= $3::date::timestamp AT TIME ZONE $2::text AND at < ($4::date + 1)::timestamp AT TIME ZONE $2::text
)`;

const COUNTS = `count(e.kind) FILTER (WHERE e.kind = 'added')::int AS added,
  count(e.kind) FILTER (WHERE e.kind = 'completed')::int AS completed,
  count(e.kind) FILTER (WHERE e.kind = 'cancelled')::int AS cancelled`;

interface Counts {
  added: number;
  completed: number;
  cancelled: number;
}

/** How many jobs came in, got done, and were called off, and how long they took. */
export async function jobs({ companyId }: AuthContext, { from, to, timeZone }: ZonedRange) {
  const query = async <T extends object>(sql: string) =>
    (await tenantQuery<T>(pool, companyId, `WITH ${EVENTS} ${sql}`, [timeZone, from, to])).rows;
  const [totals, months] = await Promise.all([
    query<Counts & { averageDays: number | null }>(
      // From being added to being completed. A job entered after the work was done says nothing about that.
      `SELECT ${COUNTS}, avg(e.days) FILTER (WHERE e.days >= 0) AS "averageDays" FROM events e`,
    ),
    query<Counts & { month: string }>(
      `SELECT to_char(m.month, 'YYYY-MM') AS month, ${COUNTS}
       FROM generate_series(date_trunc('month', $3::date::timestamp), $4::date::timestamp, interval '1 month') AS m (month)
       LEFT JOIN events e ON e.month = m.month GROUP BY m.month ORDER BY m.month`,
    ),
  ]);
  return { totals: totals[0]!, months };
}
