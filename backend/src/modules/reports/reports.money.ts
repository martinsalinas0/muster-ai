import type { AuthContext } from '../../auth/roles.ts';
import { pool } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { Range } from '../exports/exports.schemas.ts';
import type { PaymentMethod } from '../invoices/invoices.schemas.ts';

// $1 is the company, and $2 and $3 the first and last day. Drafts and void invoices were never owed.
const BILLED = `billed AS (
  SELECT issued_on AS day, total_cents, tax_cents FROM invoices
  WHERE company_id = $1 AND status IN ('sent', 'paid') AND issued_on BETWEEN $2::date AND $3::date
)`;
const RECEIVED = `received AS (
  SELECT received_on AS day, amount_cents, method FROM invoice_payments
  WHERE company_id = $1 AND received_on BETWEEN $2::date AND $3::date
)`;

/** What was billed, by invoice date, and what came in, by the day it was received. */
export async function moneyIn({ companyId }: AuthContext, { from, to }: Range) {
  const query = async <T extends object>(sql: string) => (await tenantQuery<T>(pool, companyId, sql, [from, to])).rows;
  const [totals, months, methods] = await Promise.all([
    query<{ invoices: number; billedCents: number; taxCents: number; payments: number; receivedCents: number }>(
      `WITH ${BILLED}, ${RECEIVED}
       SELECT * FROM
         (SELECT count(*)::int AS invoices, COALESCE(sum(total_cents), 0)::float8 AS "billedCents",
                 COALESCE(sum(tax_cents), 0)::float8 AS "taxCents" FROM billed) b,
         (SELECT count(*)::int AS payments, COALESCE(sum(amount_cents), 0)::float8 AS "receivedCents" FROM received) r`,
    ),
    query<{ month: string; billedCents: number; receivedCents: number }>(
      `WITH ${BILLED}, ${RECEIVED}
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              (SELECT COALESCE(sum(total_cents), 0)::float8 FROM billed WHERE date_trunc('month', day::timestamp) = m.month) AS "billedCents",
              (SELECT COALESCE(sum(amount_cents), 0)::float8 FROM received WHERE date_trunc('month', day::timestamp) = m.month) AS "receivedCents"
       FROM generate_series(date_trunc('month', $2::date::timestamp), $3::date::timestamp, interval '1 month') AS m (month)
       ORDER BY m.month`,
    ),
    query<{ method: PaymentMethod | null; payments: number; receivedCents: number }>(
      `WITH ${RECEIVED}
       SELECT method, count(*)::int AS payments, sum(amount_cents)::float8 AS "receivedCents"
       FROM received GROUP BY method ORDER BY sum(amount_cents) DESC, method`,
    ),
  ]);
  return { totals: totals[0]!, months, methods };
}

const MAX_CUSTOMERS = 50;

/** Every unpaid invoice, with how many days late it is. $2 is the time zone. */
const OWED = `owed AS (
  SELECT id, number, customer_id, due_on, total_cents - paid_cents AS cents,
         GREATEST(0, (now() AT TIME ZONE $2::text)::date - due_on) AS late
  FROM invoices WHERE company_id = $1 AND status = 'sent' AND total_cents > paid_cents
)`;
const AGE = `CASE WHEN late = 0 THEN 0 WHEN late <= 30 THEN 1 WHEN late <= 60 THEN 2 WHEN late <= 90 THEN 3 ELSE 4 END`;
/** By how many days late. */
const AGES = ['not_due', '1_30', '31_60', '61_90', 'over_90'] as const;

interface OwingCustomer {
  id: string;
  name: string;
  owedCents: number;
  lateCents: number;
  /** The oldest first. */
  invoices: { id: string; number: number; dueOn: string; owedCents: number; daysLate: number }[];
}

/** Who owes the company money now, and how late it is. */
export async function owed({ companyId }: AuthContext, timeZone: string) {
  const query = async <T extends object>(sql: string) =>
    (await tenantQuery<T>(pool, companyId, `WITH ${OWED} ${sql}`, [timeZone])).rows;
  const [totals, ages, customers] = await Promise.all([
    query<{ customers: number; invoices: number; owedCents: number; lateInvoices: number; lateCents: number }>(
      `SELECT count(DISTINCT customer_id)::int AS customers, count(*)::int AS invoices, COALESCE(sum(cents), 0)::float8 AS "owedCents",
              count(*) FILTER (WHERE late > 0)::int AS "lateInvoices",
              COALESCE(sum(cents) FILTER (WHERE late > 0), 0)::float8 AS "lateCents" FROM owed`,
    ),
    query<{ n: number; invoices: number; owedCents: number }>(
      `SELECT ${AGE} AS n, count(*)::int AS invoices, sum(cents)::float8 AS "owedCents" FROM owed GROUP BY 1`,
    ),
    query<OwingCustomer>(
      `SELECT cu.id, cu.name, sum(o.cents)::float8 AS "owedCents", COALESCE(sum(o.cents) FILTER (WHERE o.late > 0), 0)::float8 AS "lateCents",
              json_agg(json_build_object('id', o.id, 'number', o.number, 'dueOn', o.due_on, 'owedCents', o.cents, 'daysLate', o.late)
                ORDER BY o.due_on, o.number) AS invoices
       FROM owed o JOIN customers cu ON cu.company_id = $1 AND cu.id = o.customer_id
       GROUP BY cu.id, cu.name ORDER BY sum(o.cents) DESC, cu.id LIMIT ${MAX_CUSTOMERS}`,
    ),
  ]);
  return {
    totals: totals[0]!,
    ages: AGES.map((age, n) => {
      const { invoices = 0, owedCents = 0 } = ages.find((row) => row.n === n) ?? {};
      return { age, invoices, owedCents };
    }),
    customers,
  };
}
