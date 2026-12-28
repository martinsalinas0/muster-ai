import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { ZonedRange } from './reports.schemas.ts';

/**
 * Every quote the customer was sent, by its quote date, and what became of it. $1 is the company,
 * $2 the time zone, which decides what has expired, and $3 and $4 the first and last day.
 */
const OFFERED = `offered AS (
  SELECT id, number, title, customer_id, total_cents AS cents, expires_on, date_trunc('month', issued_on::timestamp) AS month,
         extract(epoch FROM answered_at - sent_at)::float8 / 86400 AS days,
         CASE WHEN status = 'sent' AND expires_on < (now() AT TIME ZONE $2::text)::date THEN 'expired'
              WHEN status = 'sent' THEN 'waiting' ELSE status END AS outcome
  FROM quotes WHERE company_id = $1 AND status <> 'draft' AND issued_on BETWEEN $3::date AND $4::date
)`;

const OUTCOMES = ['accepted', 'declined', 'waiting', 'expired'] as const;
type Outcome = (typeof OUTCOMES)[number];
const MAX_WAITING = 50;

/** How many quotes got a yes or a no, and for how much. */
export async function quotes({ companyId }: AuthContext, { from, to, timeZone }: ZonedRange) {
  const query = async <T extends object>(sql: string) =>
    (await tenantQuery<T>(pool, companyId, `WITH ${OFFERED} ${sql}`, [timeZone, from, to])).rows;
  const [totals, found, months, waiting] = await Promise.all([
    query<{ quotes: number; cents: number; averageDays: number | null }>(
      `SELECT count(*)::int AS quotes, COALESCE(sum(cents), 0)::float8 AS cents,
              avg(days) FILTER (WHERE outcome IN ('accepted', 'declined') AND days >= 0) AS "averageDays" FROM offered`,
    ),
    query<{ outcome: Outcome; quotes: number; cents: number }>(
      `SELECT outcome, count(*)::int AS quotes, sum(cents)::float8 AS cents FROM offered GROUP BY outcome`,
    ),
    query<{ month: string; quotes: number; accepted: number }>(
      `SELECT to_char(m.month, 'YYYY-MM') AS month, count(o.id)::int AS quotes,
              count(o.id) FILTER (WHERE o.outcome = 'accepted')::int AS accepted
       FROM generate_series(date_trunc('month', $3::date::timestamp), $4::date::timestamp, interval '1 month') AS m (month)
       LEFT JOIN offered o ON o.month = m.month GROUP BY m.month ORDER BY m.month`,
    ),
    query<{ id: string; number: number; title: string; customerName: string; cents: number; expiresOn: string }>(
      `SELECT o.id, o.number, o.title, cu.name AS "customerName", o.cents, o.expires_on::text AS "expiresOn"
       FROM offered o JOIN customers cu ON cu.company_id = $1 AND cu.id = o.customer_id
       WHERE o.outcome = 'waiting' ORDER BY o.expires_on, o.number LIMIT ${MAX_WAITING}`,
    ),
  ]);
  return {
    totals: totals[0]!,
    outcomes: OUTCOMES.map((outcome) => {
      const { quotes = 0, cents = 0 } = found.find((row) => row.outcome === outcome) ?? {};
      return { outcome, quotes, cents };
    }),
    months,
    waiting,
  };
}
