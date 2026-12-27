import { dayFromNow } from './invoices';

export type ExportKind = 'invoices' | 'invoice-lines' | 'payments' | 'customers';

/** What can be downloaded. Customers do not depend on the dates. */
export const EXPORTS: { kind: ExportKind; title: string; about: string }[] = [
  { kind: 'invoices', title: 'Invoices', about: 'One row per invoice, by invoice date: totals, tax, paid, and still owed.' },
  { kind: 'invoice-lines', title: 'Invoice lines', about: 'One row for every service or part on those invoices.' },
  { kind: 'payments', title: 'Payments received', about: 'One row per payment, by the day you received it.' },
  { kind: 'customers', title: 'Customers', about: 'Every customer, whatever the dates. Your notes are left out.' },
];

export interface Range {
  from: string;
  to: string;
}

export const PERIODS = [
  { id: 'this-month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'this-year', label: 'This year' },
  { id: 'last-year', label: 'Last year' },
] as const;
export type Period = (typeof PERIODS)[number]['id'];

const day = (year: number, month: number, date: number) => dayFromNow(0, new Date(year, month, date));

/** The first and last day of a period. */
export function rangeOf(period: Period, now = new Date()): Range {
  const [year, month] = [now.getFullYear(), now.getMonth()];
  switch (period) {
    // Day 0 is the last day of the month before.
    case 'this-month':
      return { from: day(year, month, 1), to: day(year, month + 1, 0) };
    case 'last-month':
      return { from: day(year, month - 1, 1), to: day(year, month, 0) };
    case 'this-year':
      return { from: day(year, 0, 1), to: day(year, 11, 31) };
    case 'last-year':
      return { from: day(year - 1, 0, 1), to: day(year - 1, 11, 31) };
  }
}

/** Why the API would refuse these dates, or null. */
export function rangeProblem({ from, to }: Range): string | null {
  if (!from || !to) return 'Choose both dates.';
  if (to < from) return 'The last day is before the first.';
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 > 731 ? 'Choose at most two years at a time.' : null;
}

export const exportPath = (kind: ExportKind, range: Range) =>
  kind === 'customers' ? '/exports/customers' : `/exports/${kind}?${new URLSearchParams({ ...range })}`;

export const exportFileName = (kind: ExportKind, { from, to }: Range) =>
  kind === 'customers' ? 'customers.csv' : `${kind}-${from}-to-${to}.csv`;
