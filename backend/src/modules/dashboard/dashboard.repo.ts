import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { jobViews } from '../jobs/jobs.views.ts';
import type { JobStatus } from '../jobs/jobs.schemas.ts';

/** Months in the history, including the current one. */
const MONTHS = 6;
const LIST_LIMIT = 6;

// In every query below, $1 is the company and $2 the time zone.
const VIEWS = jobViews('j', '$2');

export interface JobCounts {
  new: number;
  scheduled: number;
  inProgress: number;
  today: number;
  late: number;
  unassigned: number;
  needsAttention: number;
  /** Jobs with a problem that nobody sorted yet. */
  problems: number;
}

export async function countJobs(db: Queryable, companyId: string, timeZone: string): Promise<JobCounts> {
  const { rows } = await tenantQuery<JobCounts>(
    db,
    companyId,
    `SELECT count(*) FILTER (WHERE j.status = 'new')::int AS new,
            count(*) FILTER (WHERE j.status = 'scheduled')::int AS scheduled,
            count(*) FILTER (WHERE j.status = 'in_progress')::int AS "inProgress",
            count(*) FILTER (WHERE ${VIEWS.today})::int AS today,
            count(*) FILTER (WHERE ${VIEWS.late})::int AS late,
            count(*) FILTER (WHERE ${VIEWS.unassigned})::int AS unassigned,
            count(*) FILTER (WHERE ${VIEWS.needs_attention})::int AS "needsAttention",
            count(*) FILTER (WHERE ${VIEWS.problems})::int AS problems
     FROM jobs j WHERE j.company_id = $1`,
    [timeZone],
  );
  return rows[0]!;
}

export interface DashboardJob {
  id: string;
  title: string;
  status: JobStatus;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  customerName: string;
  contractorName: string | null;
  assignedEmployeeName: string | null;
  /** Everyone else on the job. */
  crew: { name: string }[];
  isLate: boolean;
  isUnassigned: boolean;
}

/** The first few of today's jobs, or of the jobs that are late or have nobody assigned. */
export async function listJobs(
  db: Queryable,
  companyId: string,
  timeZone: string,
  which: 'today' | 'needsAttention',
): Promise<DashboardJob[]> {
  const filter = which === 'today' ? VIEWS.today : VIEWS.needs_attention;
  const { rows } = await tenantQuery<DashboardJob>(
    db,
    companyId,
    `SELECT j.id, j.title, j.status, j.scheduled_start AS "scheduledStart", j.scheduled_end AS "scheduledEnd",
            cu.name AS "customerName", co.name AS "contractorName", e.name AS "assignedEmployeeName",
            (SELECT COALESCE(json_agg(json_build_object('name', COALESCE(we.name, wk.name)) ORDER BY w.position), '[]')
             FROM job_crew w
             LEFT JOIN employees we ON we.company_id = w.company_id AND we.id = w.employee_id
             LEFT JOIN contractors wk ON wk.company_id = w.company_id AND wk.id = w.contractor_id
             WHERE w.company_id = $1 AND w.job_id = j.id) AS crew,
            ${VIEWS.late} AS "isLate", ${VIEWS.unassigned} AS "isUnassigned"
     FROM jobs j
     JOIN customers cu ON cu.company_id = j.company_id AND cu.id = j.customer_id
     LEFT JOIN contractors co ON co.company_id = j.company_id AND co.id = j.contractor_id
     LEFT JOIN employees e ON e.company_id = j.company_id AND e.id = j.assigned_employee_id
     WHERE j.company_id = $1 AND ${filter}
     ORDER BY COALESCE(j.scheduled_start, j.scheduled_end) NULLS LAST, j.created_at, j.id
     LIMIT ${LIST_LIMIT}`,
    [timeZone],
  );
  return rows;
}

export interface MonthRow {
  /** Such as 2026-12. */
  month: string;
  completedJobs: number;
  /** Completed jobs that have a price. */
  pricedJobs: number;
  completedCents: number;
}

/** Completed jobs per month, oldest first, ending with the current month. */
export async function listMonths(db: Queryable, companyId: string, timeZone: string): Promise<MonthRow[]> {
  // The sum can outgrow a 32-bit integer; float8 is exact far beyond any real total.
  const { rows } = await tenantQuery<MonthRow>(
    db,
    companyId,
    `SELECT to_char(m.start, 'YYYY-MM') AS month,
            count(j.id)::int AS "completedJobs",
            count(j.amount_cents)::int AS "pricedJobs",
            COALESCE(sum(j.amount_cents), 0)::float8 AS "completedCents"
     FROM generate_series(
            date_trunc('month', now() AT TIME ZONE $2::text) - interval '${MONTHS - 1} months',
            date_trunc('month', now() AT TIME ZONE $2::text),
            interval '1 month') AS m(start)
     LEFT JOIN jobs j ON j.company_id = $1 AND j.status = 'completed'
       AND j.completed_at >= m.start AT TIME ZONE $2::text
       AND j.completed_at < (m.start + interval '1 month') AT TIME ZONE $2::text
     GROUP BY m.start ORDER BY m.start`,
    [timeZone],
  );
  return rows;
}

export interface PeopleCounts {
  customers: number;
  newCustomers: number;
  employees: number;
  contractors: number;
}

/** Customers, those added this month, and active employees and contractors. */
export async function countPeople(db: Queryable, companyId: string, timeZone: string): Promise<PeopleCounts> {
  const { rows } = await tenantQuery<PeopleCounts>(
    db,
    companyId,
    `SELECT (SELECT count(*)::int FROM customers WHERE company_id = $1) AS customers,
            (SELECT count(*)::int FROM customers WHERE company_id = $1
              AND created_at >= date_trunc('month', now() AT TIME ZONE $2::text) AT TIME ZONE $2::text) AS "newCustomers",
            (SELECT count(*)::int FROM employees WHERE company_id = $1 AND is_active) AS employees,
            (SELECT count(*)::int FROM contractors WHERE company_id = $1 AND is_active) AS contractors`,
    [timeZone],
  );
  return rows[0]!;
}

/** The total price of jobs that are not finished yet. */
export async function sumOpenCents(db: Queryable, companyId: string): Promise<number> {
  const { rows } = await tenantQuery<{ cents: number }>(
    db,
    companyId,
    `SELECT COALESCE(sum(j.amount_cents), 0)::float8 AS cents FROM jobs j WHERE j.company_id = $1 AND ${VIEWS.open}`,
  );
  return rows[0]!.cents;
}

const WARN_DAYS = 30;

export interface ExpiringPaper {
  id: string;
  kind: 'license' | 'insurance';
  expiresOn: string;
  contractorId: string;
  contractorName: string;
}

/** Papers of active contractors that have run out or soon will, the most urgent first. */
export async function expiringPapers(db: Queryable, companyId: string, timeZone: string) {
  const { rows } = await tenantQuery<ExpiringPaper & { total: number }>(
    db,
    companyId,
    `SELECT p.id, p.kind, p.expires_on::text AS "expiresOn", k.id AS "contractorId", k.name AS "contractorName",
            count(*) OVER ()::int AS total
       FROM contractor_papers p JOIN contractors k ON k.company_id = p.company_id AND k.id = p.contractor_id
      WHERE p.company_id = $1 AND k.is_active AND p.expires_on <= (now() AT TIME ZONE $2::text)::date + ${WARN_DAYS}
      ORDER BY p.expires_on, k.name, p.id LIMIT ${LIST_LIMIT}`,
    [timeZone],
  );
  return { total: rows[0]?.total ?? 0, items: rows.map(({ total: _, ...paper }) => paper) };
}
