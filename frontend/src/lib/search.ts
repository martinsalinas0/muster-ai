import { invoiceStatusNames, invoicesHref } from './invoices';
import { jobQuery, statusNames } from './jobs';
import { personQuery } from './people';
import { quoteStatusNames, quotesHref } from './quotes';

export type SearchKind = 'customers' | 'jobs' | 'quotes' | 'invoices' | 'employees' | 'contractors';

export interface Found {
  id: string;
  title: string;
  detail: string | null;
  status?: string;
}

export interface SearchAnswer {
  /** Only lists with a match, each with its first few. */
  groups: { kind: SearchKind; total: number; items: Found[] }[];
}

/** One letter would match nearly everything. */
export const MIN_SEARCH = 2;

export const searchPath = (text: string) => `/search?${new URLSearchParams({ search: text })}`;

const people = (kind: SearchKind) => (search: string) => `/${kind}${personQuery({ search, isActive: '', page: 1 })}`;

/** How each kind is called, and the page that lists all of its matches. */
export const searchKinds: Record<SearchKind, { title: string; all: (search: string) => string; statuses?: Record<string, string> }> = {
  customers: { title: 'Customers', all: people('customers') },
  jobs: { title: 'Jobs', all: (search) => `/jobs${jobQuery({ search, status: '', page: 1 })}`, statuses: statusNames },
  quotes: { title: 'Quotes', all: (search) => quotesHref({ search }), statuses: quoteStatusNames },
  invoices: { title: 'Invoices', all: (search) => invoicesHref({ search }), statuses: invoiceStatusNames },
  employees: { title: 'Employees', all: people('employees') },
  contractors: { title: 'Contractors', all: people('contractors') },
};
