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

/** The address of a report whose days depend on the time zone. */
export const reportPath = (report: 'jobs' | 'people' | 'customers' | 'quotes' | 'callbacks', range: Range, timeZone = here()) =>
  `/reports/${report}?${new URLSearchParams({ ...range, timeZone })}`;

export interface Worker {
  id: string;
  name: string;
  jobs: number;
  priceCents: number;
}

export interface PeopleReport {
  totals: { jobs: number; priceCents: number; withoutPrice: number; withNobody: number };
  /** Only those with a job. The busiest first. */
  employees: Worker[];
  contractors: Worker[];
}

/** Finished jobs, and how many of them had to be put right. */
export interface CalledBack {
  jobs: number;
  calledBack: number;
}

export interface CallbacksReport {
  totals: CalledBack & { callbacks: number; priceCents: number; costCents: number };
  months: (CalledBack & { month: string })[];
  /** Only those with a callback, the most first. */
  employees: (CalledBack & { id: string; name: string })[];
  contractors: (CalledBack & { id: string; name: string })[];
  /** At most 50, the latest first. */
  jobs: { id: string; title: string; customerName: string; completedAt: string; callbacks: number; costCents: number }[];
}

export const calledBackText = ({ jobs, calledBack }: CalledBack) => `${calledBack} of ${jobsText(jobs)} needed a callback`;

/** Never rounded to nothing, or to all, when it is not. */
export function shareText({ jobs, calledBack }: CalledBack): string {
  if (jobs === 0 || calledBack === 0) return '0%';
  if (calledBack === jobs) return '100%';
  return `${Math.min(99, Math.max(1, Math.round((calledBack / jobs) * 100)))}%`;
}

export interface CustomersReport {
  totals: { customers: number; added: number; billedCustomers: number; billedCents: number };
  months: { month: string; added: number }[];
  /** At most ten. */
  best: { id: string; name: string; invoices: number; billedCents: number }[];
  quiet: { days: number; total: number; items: { id: string; name: string; lastJobAt: string }[] };
}

export const outcomeText = {
  accepted: 'Accepted',
  declined: 'Declined',
  waiting: 'Waiting for an answer',
  expired: 'Expired without an answer',
} as const;

interface QuoteOutcome {
  outcome: keyof typeof outcomeText;
  quotes: number;
  cents: number;
}

export interface QuotesReport {
  totals: { quotes: number; cents: number; averageDays: number | null };
  outcomes: QuoteOutcome[];
  months: { month: string; quotes: number; accepted: number }[];
  /** At most 50, those that run out first. */
  waiting: { id: string; number: number; title: string; customerName: string; cents: number; expiresOn: string }[];
}

/** How many of the answers were a yes. */
export function yesText(outcomes: readonly QuoteOutcome[]): string {
  const count = (which: string) => outcomes.find(({ outcome }) => outcome === which)?.quotes ?? 0;
  const answered = count('accepted') + count('declined');
  return answered === 0 ? 'None yet' : `${Math.round((count('accepted') / answered) * 100)}%`;
}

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
