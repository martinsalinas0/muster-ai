import { describe, expect, it } from 'vitest';
import type { User } from '../src/lib/api';
import { readInvoiceFilters } from '../src/lib/invoices';
import { readJobFilters } from '../src/lib/jobs';
import { currentCategory, currentLink, readMenuState, staffMenu } from '../src/lib/menu';
import { readQuoteFilters } from '../src/lib/quotes';
import { readRequestFilters } from '../src/lib/work-requests';

const as = (role: User['role']): User => ({ id: 'u', companyId: 'c', email: 'u@example.test', name: 'U', firstName: 'U', lastName: null, role });
const menu = staffMenu(as('owner'));

/** The labels highlighted at an address. */
function at(address: string) {
  const { pathname, searchParams } = new URL(address, 'https://muster.test');
  const category = currentCategory(menu, pathname);
  return [category?.label, category && currentLink(category, pathname, searchParams.get('status'))?.label];
}

describe('what each role gets', () => {
  it.each(['owner', 'admin'] as const)('shows an %s everything', (role) => {
    expect(staffMenu(as(role)).map(({ label }) => label)).toEqual(['Home', 'Calendar', 'Route', 'Requests', 'Jobs', 'Shopping list', 'Checklists', 'Quotes', 'Invoices', 'Contractor pay', 'Price list', 'Reports', 'Export', 'People']);
  });

  it('shows an employee no requests, checklists, quotes, invoices, reports, or export', () => {
    const employee = staffMenu(as('employee'));
    expect(employee.map(({ label }) => label)).toEqual(['Home', 'Calendar', 'Route', 'Jobs', 'Shopping list', 'People']);
    expect(JSON.stringify(employee)).not.toMatch(/requests|checklists|quotes|invoices|contractor-pay|price-list|reports|export/);
  });

  it('shows company requests only to whoever runs Muster', () => {
    const operator = staffMenu({ ...as('owner'), isOperator: true });
    expect(operator.map(({ label }) => label)).toEqual([...menu.map(({ label }) => label), 'Company requests']);
    expect(operator.at(-1)?.links.map(({ label }) => label)).toEqual(['All', 'New', 'Invited', 'Joined', 'Declined']);
    expect(JSON.stringify(menu)).not.toContain('company-requests');
    const chosen = currentCategory(operator, '/company-requests')!;
    expect(currentLink(chosen, '/company-requests', 'invited')?.label).toBe('Invited');
  });

  it('lists the three kinds of people', () => {
    expect(menu.at(-1)?.links.map(({ href }) => href)).toEqual(['/customers', '/employees', '/contractors']);
  });
});

describe('links', () => {
  it.each([
    ['requests', readRequestFilters],
    ['jobs', readJobFilters],
    ['quotes', readQuoteFilters],
    ['invoices', readInvoiceFilters],
  ] as const)('gives every %s link a status its list understands', (id, read) => {
    const links = menu.find((category) => category.id === id)!.links;
    const statuses = links.map(({ href }) => read(new URL(href, 'https://muster.test').searchParams).status);
    expect(statuses[0]).toBe('');
    expect(statuses.slice(1).every(Boolean)).toBe(true);
    expect(new Set(statuses).size).toBe(links.length);
  });
});

describe('what is highlighted', () => {
  it.each([
    ['/', 'Home', undefined],
    ['/calendar?view=day', 'Calendar', undefined],
    ['/route?person=employee:x', 'Route', undefined],
    ['/jobs', 'Jobs', 'All'],
    ['/jobs?search=roof&page=2', 'Jobs', 'All'],
    ['/jobs?status=in_progress&page=2', 'Jobs', 'In progress'],
    ['/jobs?status=nonsense', 'Jobs', 'All'],
    ['/jobs/some-id', 'Jobs', undefined],
    ['/jobs/some-id?status=new', 'Jobs', undefined],
    ['/invoices?status=overdue', 'Invoices', 'Past due'],
    ['/contractor-pay?state=paid', 'Contractor pay', undefined],
    ['/shopping?when=next', 'Shopping list', undefined],
    ['/checklists', 'Checklists', undefined],
    ['/reports/owed', 'Reports', 'Who owes you'],
    ['/reports/profit', 'Reports', 'Profit'],
    ['/reports/callbacks', 'Reports', 'Callbacks'],
    ['/reports/customers', 'Reports', 'Customers'],
    ['/reports/quotes', 'Reports', 'Quotes'],
    ['/export', 'Export', undefined],
    ['/requests?status=new', 'Requests', 'New'],
    ['/requests/some-id', 'Requests', undefined],
    ['/quotes/new', 'Quotes', undefined],
    ['/price-list/parts?search=valve', 'Price list', 'Parts'],
    ['/customers', 'People', 'Customers'],
    ['/employees/some-id/edit', 'People', 'Employees'],
    ['/account', undefined, undefined],
    ['/jobsite', undefined, undefined],
  ])('%s', (address, category, link) => {
    expect(at(address)).toEqual([category, link]);
  });
});

describe('the remembered state', () => {
  it('reads what was saved', () => {
    expect(readMenuState('{"collapsed":true,"open":["jobs"]}')).toEqual({ collapsed: true, open: ['jobs'] });
  });

  it.each([null, '', 'null', '{', '[]', '{"collapsed":"yes","open":{}}'])('falls back for %s', (saved) => {
    expect(readMenuState(saved)).toEqual({ collapsed: false, open: [] });
  });
});
