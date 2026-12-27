import type { Range } from './exports';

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

export const profitPath = (range: Range, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') =>
  `/reports/profit?${new URLSearchParams({ ...range, timeZone })}`;

const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const monthText = (text: string) => month.format(new Date(`${text}-01T00:00:00Z`));

export const jobsText = (jobs: number) => (jobs === 1 ? '1 job' : `${jobs} jobs`);

/** What the numbers do not show, in words. */
export function gapsText({ withoutPrice, withoutCosts }: ProfitReport['totals']): string[] {
  return [
    ...(withoutCosts > 0
      ? [`${jobsText(withoutCosts)} ${withoutCosts === 1 ? 'has' : 'have'} no costs entered, so the whole price counts as profit.`]
      : []),
    ...(withoutPrice > 0 ? [`${jobsText(withoutPrice)} ${withoutPrice === 1 ? 'has' : 'have'} no price and ${withoutPrice === 1 ? 'is' : 'are'} left out.`] : []),
  ];
}
