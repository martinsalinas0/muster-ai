import type { Range } from './exports';
import { formatDate, paymentText, type Payment } from './invoices';

interface Sums {
  jobs: number;
  priceCents: number;
  costCents: number;
  profitCents: number;
}

export interface JobProfit extends Omit<Sums, 'jobs'> {
  id: string;
  title: string;
  customerName: string;
}

export interface CustomerProfit extends Sums {
  id: string;
  name: string;
}

export interface ProfitReport {
  /** Jobs without a price are left out of the sums and only counted. */
  totals: Sums & { withoutPrice: number; withoutCosts: number };
  /** Every month in the range, such as 2027-01. */
  months: (Sums & { month: string })[];
  jobs: { best: JobProfit[]; worst: JobProfit[] };
  customers: { best: CustomerProfit[]; worst: CustomerProfit[] };
}

const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const profitPath = (range: Range, timeZone = here()) =>
  `/reports/profit?${new URLSearchParams({ ...range, timeZone })}`;

const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const monthText = (text: string) => month.format(new Date(`${text}-01T00:00:00Z`));

export const countText = (n: number, one: string) => (n === 1 ? `1 ${one}` : `${n} ${one}s`);
export const jobsText = (jobs: number) => countText(jobs, 'job');

/** What the numbers do not show, in words. */
export function gapsText({ withoutPrice, withoutCosts }: ProfitReport['totals']): string[] {
  return [
    ...(withoutCosts > 0
      ? [`${jobsText(withoutCosts)} ${withoutCosts === 1 ? 'has' : 'have'} no costs entered, so the whole price counts as profit.`]
      : []),
    ...(withoutPrice > 0 ? [`${jobsText(withoutPrice)} ${withoutPrice === 1 ? 'has' : 'have'} no price and ${withoutPrice === 1 ? 'is' : 'are'} left out.`] : []),
  ];
}

export interface MoneyReport {
  totals: { invoices: number; billedCents: number; taxCents: number; payments: number; receivedCents: number };
  months: { month: string; billedCents: number; receivedCents: number }[];
  /** The method is null for payments from before it was recorded. */
  methods: { method: Payment['method']; payments: number; receivedCents: number }[];
}

/** Invoices and payments have dates without a time, so there is no time zone. */
export const moneyPath = (range: Range) => `/reports/money?${new URLSearchParams({ ...range })}`;

export const methodText = (method: Payment['method']) => paymentText({ method, reference: null }) || 'Not recorded';

export interface OwedReport {
  totals: { customers: number; invoices: number; owedCents: number; lateInvoices: number; lateCents: number };
  ages: { age: keyof typeof ageText; invoices: number; owedCents: number }[];
  /** At most 50, those who owe the most first. */
  customers: {
    id: string;
    name: string;
    owedCents: number;
    lateCents: number;
    invoices: { id: string; number: number; dueOn: string; owedCents: number; daysLate: number }[];
  }[];
}

export const ageText = {
  not_due: 'Not due yet',
  '1_30': '1 to 30 days late',
  '31_60': '31 to 60 days late',
  '61_90': '61 to 90 days late',
  over_90: 'Over 90 days late',
} as const;

export const owedPath = (timeZone = here()) => `/reports/owed?${new URLSearchParams({ timeZone })}`;

export const lateText = ({ daysLate, dueOn }: { daysLate: number; dueOn: string }) =>
  daysLate > 0 ? `${countText(daysLate, 'day')} late` : `due ${formatDate(dueOn)}`;

export interface JobsReport {
  /** The average is null when nothing was completed. */
  totals: { added: number; completed: number; cancelled: number; averageDays: number | null };
  months: { month: string; added: number; completed: number; cancelled: number }[];
}

export const jobsReportPath = (range: Range, timeZone = here()) => `/reports/jobs?${new URLSearchParams({ ...range, timeZone })}`;

export function daysText(days: number | null): string {
  if (days === null) return 'None yet';
  return days < 0.95 ? 'Under a day' : countText(Math.round(days * 10) / 10, 'day');
}

const short = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
export const shortMonth = (text: string) => short.format(new Date(`${text}-01T00:00:00Z`));

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const wholeDollars = (cents: number) => dollars.format(cents / 100);

/** The top of a chart: the first round number that nothing goes over, whose half is round too. */
export function niceTop(most: number): number {
  const unit = 10 ** Math.floor(Math.log10(most));
  return [1, 2, 4, 6, 8, 10].map((n) => n * unit).find((n) => n >= most) ?? most;
}
