import type { CompanyDetails } from './api';

export interface StatementLine {
  id: string;
  number: number;
  jobTitle: string | null;
  /** Dates without a time, such as 2027-01-31. */
  issuedOn: string;
  dueOn: string;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  isPastDue: boolean;
}

/** Everything one customer owes today. */
export interface Statement {
  company: CompanyDetails;
  customer: { id: string; name: string; address: string | null; email: string | null };
  invoices: StatementLine[];
  owedCents: number;
  pastDueCents: number;
}

/** Decides what is past due today. */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const statementPath = (customerId: string, timeZone = deviceTimeZone()) =>
  `/customers/${encodeURIComponent(customerId)}/statement?${new URLSearchParams({ timeZone })}`;
