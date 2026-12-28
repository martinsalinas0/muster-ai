import type { Job } from './jobs';
import type { Expiry } from './papers';

export type DashboardJob = Pick<
  Job,
  'id' | 'title' | 'status' | 'scheduledStart' | 'scheduledEnd' | 'customerName' | 'contractorName' | 'assignedEmployeeName'
> & { crew: { name: string }[]; isLate: boolean; isUnassigned: boolean };

export interface Dashboard {
  counts: {
    new: number;
    scheduled: number;
    inProgress: number;
    today: number;
    late: number;
    unassigned: number;
    needsAttention: number;
    /** Jobs with a problem that nobody sorted yet. */
    problems: number;
  };
  /** The first few; `counts` has the totals. */
  today: DashboardJob[];
  needsAttention: DashboardJob[];
  people: { customers: number; newCustomers: number; employees: number; contractors: number };
  /** Oldest first, ending with the current month. */
  completed: { month: string; jobs: number }[];
  /** Work requests to answer. Only for owners and admins, like the money. */
  newRequests?: number;
  /** Contractors' papers that have run out or soon will: the first few. Only for owners and admins. */
  papers?: { total: number; items: (Expiry & { id: string; contractorId: string; contractorName: string })[] };
  money?: {
    invoices: {
      unpaidCount: number;
      unpaidCents: number;
      overdueCount: number;
      overdueCents: number;
      paidThisMonthCents: number;
    };
    openCents: number;
    averageCents: number | null;
    completed: { month: string; cents: number }[];
  };
}

/** The API needs the time zone to know when today and this month begin. */
export function dashboardPath(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  return timeZone ? `/dashboard?${new URLSearchParams({ timeZone })}` : '/dashboard';
}

const monthName = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "2026-12" as "Dec 2026". */
export const formatMonth = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));

const wholeDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** For totals, where cents are noise. */
export const formatDollars = (cents: number) => wholeDollars.format(cents / 100);

/** Bar lengths in percent of the largest value. Anything above zero stays visible. */
export function barWidths(values: number[]): number[] {
  const max = Math.max(...values, 0);
  return values.map((v) => (v <= 0 ? 0 : Math.max(1, (v / max) * 100)));
}
