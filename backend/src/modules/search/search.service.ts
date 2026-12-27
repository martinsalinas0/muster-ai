import { scopeFor, type Permission } from '../../auth/permissions.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { forbidden } from '../../lib/errors.ts';
import type { Paginated } from '../../lib/pagination.ts';
import { list as listContractors } from '../contractors/contractors.service.ts';
import { list as listCustomers } from '../customers/customers.service.ts';
import { list as listEmployees } from '../employees/employees.service.ts';
import { list as listInvoices } from '../invoices/invoices.service.ts';
import { list as listJobs } from '../jobs/jobs.service.ts';
import { list as listQuotes } from '../quotes/quotes.service.ts';

interface Found {
  id: string;
  title: string;
  detail: string | null;
  status?: string;
}

const PER_KIND = 5;

interface Query {
  page: number;
  pageSize: number;
  search: string;
  timeZone: string;
}

interface Source {
  permission: Permission;
  find: (auth: AuthContext, q: Query) => Promise<{ items: Found[]; total: number }>;
}

/** Searches with a list's own service, so nobody finds here what its list would hide. */
const source = <T extends { id: string }>(
  permission: Permission,
  list: (auth: AuthContext, q: Query) => Promise<Paginated<T>>,
  show: (item: T) => Omit<Found, 'id'>,
): Source => ({
  permission,
  find: async (auth, q) => {
    const { items, pagination } = await list(auth, q);
    return { items: items.map((item) => ({ id: item.id, ...show(item) })), total: pagination.total };
  },
});

/** A business is shown by its name, so its contact person comes second, and the reverse for a contractor. */
const otherName = (p: { name: string; firstName: string | null; lastName: string | null; businessName: string | null }) =>
  [p.businessName, [p.firstName, p.lastName].filter(Boolean).join(' ')].find((each) => each && each !== p.name) ?? null;

const SOURCES = {
  customers: source('customers:read', (auth, q) => listCustomers(auth, 'all', q), (c) => ({ title: c.name, detail: otherName(c) })),
  jobs: source(
    'jobs:read',
    (auth, q) => listJobs(auth, 'all', q),
    (j) => ({ title: j.title, detail: 'customerName' in j ? j.customerName : null, status: j.status }),
  ),
  quotes: source(
    'quotes:read',
    (auth, q) => listQuotes(auth, 'all', q),
    (quote) => ({ title: `Quote #${quote.number}`, detail: `${quote.customerName}, ${quote.title}`, status: quote.status }),
  ),
  invoices: source(
    'invoices:read',
    (auth, q) => listInvoices(auth, 'all', q),
    (invoice) => ({ title: `Invoice #${invoice.number}`, detail: invoice.customerName, status: invoice.status }),
  ),
  employees: source('employees:read', (auth, q) => listEmployees(auth, q), (e) => ({ title: e.name, detail: e.jobTitle })),
  contractors: source(
    'contractors:read',
    (auth, q) => listContractors(auth, 'all', q),
    (c) => ({ title: c.name, detail: otherName(c) }),
  ),
} satisfies Record<string, Source>;

/** The lists the caller may see in full. Customers and contractors have none. */
const allowedFor = ({ role }: AuthContext) =>
  Object.entries(SOURCES).filter(([, { permission }]) => scopeFor(role, permission) === 'all');

export function assertMaySearch(auth: AuthContext): void {
  if (allowedFor(auth).length === 0) throw forbidden();
}

/** The first few matches in each of those lists. */
export async function search(auth: AuthContext, text: string) {
  const q = { page: 1, pageSize: PER_KIND, search: text, timeZone: 'UTC' };
  const groups = await Promise.all(
    allowedFor(auth).map(async ([kind, { find }]) => ({ kind, ...(await find(auth, q)) })),
  );
  return { groups: groups.filter(({ total }) => total > 0) };
}
