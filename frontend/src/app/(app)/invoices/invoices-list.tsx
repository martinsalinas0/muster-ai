'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Problem, UserOnly, Waiting, isManager } from '@/components/gate';
import { InvoiceBadge } from '@/components/invoice-badge';
import { Pager, SearchButton, filterClass } from '@/components/list';
import { buttonClass, linkClass } from '@/components/ui';
import {
  INVOICE_STATUSES,
  PAID_THIS_MONTH,
  formatDate,
  invoiceStatusNames,
  invoicesHref,
  invoicesPath,
  readInvoiceFilters,
  type Invoice,
  type InvoiceFilters,
} from '@/lib/invoices';
import { formatMoney, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

export function InvoicesList() {
  return (
    <UserOnly>
      {({ user, company }) => <List manages={isManager(user)} companyName={company.name} />}
    </UserOnly>
  );
}

function List({ manages, companyName }: { manages: boolean; companyName: string }) {
  const router = useRouter();
  const filters = readInvoiceFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<Invoice>>(invoicesPath(filters));

  function onFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    router.push(invoicesHref(readInvoiceFilters({ get: (name) => String(form.get(name) ?? '') })));
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="min-w-0 text-4xl break-words">{manages ? 'Invoices' : `Your invoices from ${companyName}`}</h1>
        {manages && (
          <Link href="/invoices/new" className={`shrink-0 ${buttonClass()}`}>
            New invoice
          </Link>
        )}
      </div>
      <form
        // Starts over when the address changes, for example on Back.
        key={`${filters.status} ${filters.search}`}
        role="search"
        onSubmit={onFilter}
        className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]"
      >
        <input
          type="search"
          name="search"
          aria-label={manages ? 'Search by number or customer' : 'Search by number'}
          placeholder={manages ? 'Number or customer' : 'Number'}
          maxLength={200}
          defaultValue={filters.search}
          className={filterClass}
        />
        <select
          name="status"
          aria-label="Status"
          defaultValue={filters.status}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className={filterClass}
        >
          <option value="">All statuses</option>
          {INVOICE_STATUSES.filter((s) => manages || s !== 'draft').map((s) => (
            <option key={s} value={s}>
              {invoiceStatusNames[s]}
            </option>
          ))}
          <option value={PAID_THIS_MONTH}>Payment this month</option>
        </select>
        <SearchButton />
      </form>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <Results data={data} filters={filters} manages={manages} />
        </div>
      )}
    </>
  );
}

function Results({ data, filters, manages }: { data: Page<Invoice>; filters: InvoiceFilters; manages: boolean }) {
  const { page, total, totalPages } = data.pagination;
  if (total === 0) {
    const filtered = filters.search !== '' || filters.status !== '';
    return (
      <div role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
        {filtered ? (
          <>
            <p>No invoices match.</p>
            <p className="mt-2">
              <Link href="/invoices" className={linkClass}>
                Show all invoices
              </Link>
            </p>
          </>
        ) : (
          <p>
            No invoices yet.{' '}
            {manages && (
              <Link href="/invoices/new" className={linkClass}>
                Create the first one
              </Link>
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <>
      <p role="status" className="mt-6 text-stone-600">
        {total} {total === 1 ? 'invoice' : 'invoices'}
        {totalPages > 1 && `, page ${page} of ${totalPages}`}
      </p>
      <InvoiceRows invoices={data.items} showCustomer={manages} />
      <Pager data={data} href={(to) => invoicesHref({ ...filters, page: to })} />
    </>
  );
}

export function InvoiceRows({ invoices, showCustomer }: { invoices: Invoice[]; showCustomer: boolean }) {
  return (
    <ul className="mt-3 border-t-2 border-charcoal">
      {invoices.map((invoice) => (
        <li key={invoice.id} className="border-b border-stone-300">
          <Link
            href={`/invoices/${invoice.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:grid-cols-[6rem_minmax(0,1fr)_7rem_10rem_8rem] md:items-center md:px-3"
          >
            <span className="text-lg font-semibold">#{invoice.number}</span>
            <span className="text-right text-lg font-semibold tabular-nums md:order-last">
              {formatMoney(invoice.totalCents)}
              {invoice.status === 'sent' && invoice.paidCents > 0 && (
                <span className="block text-sm font-normal text-stone-600">
                  {formatMoney(invoice.totalCents - invoice.paidCents)} left
                </span>
              )}
            </span>
            <span className="col-span-2 min-w-0 break-words md:col-span-1">
              {showCustomer && <span className="block">{invoice.customerName}</span>}
              {invoice.jobTitle && <span className="block text-stone-600">{invoice.jobTitle}</span>}
            </span>
            <span>
              <InvoiceBadge invoice={invoice} />
            </span>
            <span className="text-right text-stone-600 md:text-left">Due {formatDate(invoice.dueOn)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
