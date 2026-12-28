import type { User } from './api';
import { COMPANY_STATUSES, companyRequestsHref, companyStatusNames } from './company-requests';
import { INVOICE_STATUSES, invoiceStatusNames, invoicesHref } from './invoices';
import { JOB_STATUSES, jobQuery, statusNames } from './jobs';
import { KINDS } from './people';
import { PRICE_LISTS } from './price-list';
import { QUOTE_STATUSES, quoteStatusNames, quotesHref } from './quotes';
import { isManager, seesInvoices } from './roles';
import { REQUEST_STATUSES, requestStatusNames, requestsHref } from './work-requests';

export interface MenuLink {
  href: string;
  label: string;
}

export interface Category extends MenuLink {
  id: 'home' | 'calendar' | 'route' | 'requests' | 'jobs' | 'shopping' | 'checklists' | 'quotes' | 'invoices' | 'pay' | 'prices' | 'reports' | 'export' | 'people' | 'companies';
  /** Empty when the category is a plain link. */
  links: MenuLink[];
  /** The links show one list by status, instead of each being its own section. */
  byStatus?: boolean;
}

/** The side menu for owners, admins, and employees. */
export function staffMenu(user: User): Category[] {
  const jobs: Category = {
    id: 'jobs',
    label: 'Jobs',
    href: '/jobs',
    byStatus: true,
    links: [
      { href: '/jobs', label: 'All' },
      ...JOB_STATUSES.map((status) => ({
        href: `/jobs${jobQuery({ search: '', status, page: 1 })}`,
        label: statusNames[status],
      })),
    ],
  };
  const requests: Category = {
    id: 'requests',
    label: 'Requests',
    href: '/requests',
    byStatus: true,
    links: [
      { href: '/requests', label: 'All' },
      ...REQUEST_STATUSES.map((status) => ({ href: requestsHref({ status }), label: requestStatusNames[status] })),
    ],
  };
  const money: Category[] = [
    {
      id: 'quotes',
      label: 'Quotes',
      href: '/quotes',
      byStatus: true,
      links: [
        { href: '/quotes', label: 'All' },
        ...QUOTE_STATUSES.map((status) => ({ href: quotesHref({ status }), label: quoteStatusNames[status] })),
      ],
    },
    {
      id: 'invoices',
      label: 'Invoices',
      href: '/invoices',
      byStatus: true,
      links: [
        { href: '/invoices', label: 'All' },
        ...INVOICE_STATUSES.map((status) => ({ href: invoicesHref({ status }), label: invoiceStatusNames[status] })),
      ],
    },
    { id: 'pay', label: 'Contractor pay', href: '/contractor-pay', links: [] },
    {
      id: 'prices',
      label: 'Price list',
      href: '/price-list/services',
      links: Object.entries(PRICE_LISTS).map(([list, { title }]) => ({ href: `/price-list/${list}`, label: title })),
    },
  ];
  return [
    { id: 'home', label: 'Home', href: '/', links: [] },
    { id: 'calendar', label: 'Calendar', href: '/calendar', links: [] },
    { id: 'route', label: 'Route', href: '/route', links: [] },
    ...(isManager(user) ? [requests] : []),
    jobs,
    { id: 'shopping', label: 'Shopping list', href: '/shopping', links: [] },
    ...(isManager(user) ? [{ id: 'checklists', label: 'Checklists', href: '/checklists', links: [] } satisfies Category] : []),
    ...(seesInvoices(user) ? money : []),
    ...(isManager(user)
      ? ([
          {
            id: 'reports',
            label: 'Reports',
            href: '/reports/money',
            links: [
              { href: '/reports/money', label: 'Money in' },
              { href: '/reports/owed', label: 'Who owes you' },
              { href: '/reports/jobs', label: 'Jobs' },
              { href: '/reports/people', label: 'Your people' },
              { href: '/reports/customers', label: 'Customers' },
              { href: '/reports/quotes', label: 'Quotes' },
              { href: '/reports/profit', label: 'Profit' },
              { href: '/reports/callbacks', label: 'Callbacks' },
            ],
          },
          { id: 'export', label: 'Export', href: '/export', links: [] },
        ] satisfies Category[])
      : []),
    {
      id: 'people',
      label: 'People',
      href: '/customers',
      links: Object.entries(KINDS).map(([kind, { title }]) => ({ href: `/${kind}`, label: title })),
    },
    ...(user.isOperator
      ? [
          {
            id: 'companies',
            label: 'Company requests',
            href: '/company-requests',
            byStatus: true,
            links: [
              { href: '/company-requests', label: 'All' },
              ...COMPANY_STATUSES.map((status) => ({
                href: companyRequestsHref({ status }),
                label: companyStatusNames[status],
              })),
            ],
          } satisfies Category,
        ]
      : []),
  ];
}

const within = (pathname: string, href: string) =>
  pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));

/** The category a page belongs to. */
export const currentCategory = (menu: Category[], pathname: string) =>
  menu.find(({ href, links }) => [href, ...links.map((link) => link.href)].some((each) => within(pathname, each)));

/** The link to highlight inside a category. A single job, quote, or invoice has none. */
export function currentLink({ href, links, byStatus }: Category, pathname: string, status: string | null) {
  if (!byStatus) return links.find((link) => within(pathname, link.href));
  if (pathname !== href) return undefined;
  // Like the list itself, a status that does not exist shows everything.
  return links.find((link) => link.href === `${href}?status=${status}`) ?? links[0];
}

/** What the browser remembers about the menu. Nothing private belongs here. */
export interface MenuState {
  collapsed: boolean;
  open: string[];
}

export function readMenuState(saved: string | null): MenuState {
  try {
    const { collapsed, open } = JSON.parse(saved ?? '{}');
    return {
      collapsed: collapsed === true,
      open: Array.isArray(open) ? open.filter((id) => typeof id === 'string') : [],
    };
  } catch {
    return { collapsed: false, open: [] };
  }
}
