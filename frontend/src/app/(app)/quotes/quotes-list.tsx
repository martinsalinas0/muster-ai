'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Problem, UserOnly, Waiting, isManager } from '@/components/gate';
import { Pager, SearchButton, filterClass } from '@/components/list';
import { QuoteBadge } from '@/components/quote-view';
import { buttonClass, linkClass } from '@/components/ui';
import { formatDate } from '@/lib/invoices';
import { formatMoney, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import {
  QUOTE_STATUSES,
  quoteStatusNames,
  quotesHref,
  quotesPath,
  readQuoteFilters,
  type Quote,
  type QuoteFilters,
} from '@/lib/quotes';
import { useLoad } from '@/lib/use-load';

export function QuotesList() {
  return (
    <UserOnly>
      {({ user, company }) => <List manages={isManager(user)} companyName={company.name} />}
    </UserOnly>
  );
}

function List({ manages, companyName }: { manages: boolean; companyName: string }) {
  const router = useRouter();
  const filters = readQuoteFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<Quote>>(quotesPath(filters));

  function onFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    router.push(quotesHref(readQuoteFilters({ get: (name) => String(form.get(name) ?? '') })));
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="min-w-0 text-4xl break-words">{manages ? 'Quotes' : `Your quotes from ${companyName}`}</h1>
        {manages && (
          <Link href="/quotes/new" className={`shrink-0 ${buttonClass()}`}>
            New quote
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
          aria-label={manages ? 'Search by number, title, or customer' : 'Search by number or title'}
          placeholder={manages ? 'Number, title, or customer' : 'Number or title'}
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
          {QUOTE_STATUSES.filter((s) => manages || s !== 'draft').map((s) => (
            <option key={s} value={s}>
              {quoteStatusNames[s]}
            </option>
          ))}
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

function Results({ data, filters, manages }: { data: Page<Quote>; filters: QuoteFilters; manages: boolean }) {
  const { page, total, totalPages } = data.pagination;
  if (total === 0) {
    const filtered = filters.search !== '' || filters.status !== '';
    return (
      <div role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
        {filtered ? (
          <>
            <p>No quotes match.</p>
            <p className="mt-2">
              <Link href="/quotes" className={linkClass}>
                Show all quotes
              </Link>
            </p>
          </>
        ) : (
          <p>
            No quotes yet.{' '}
            {manages && (
              <Link href="/quotes/new" className={linkClass}>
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
        {total} {total === 1 ? 'quote' : 'quotes'}
        {totalPages > 1 && `, page ${page} of ${totalPages}`}
      </p>
      <QuoteRows quotes={data.items} showCustomer={manages} />
      <Pager data={data} href={(to) => quotesHref({ ...filters, page: to })} />
    </>
  );
}

export function QuoteRows({ quotes, showCustomer }: { quotes: Quote[]; showCustomer: boolean }) {
  return (
    <ul className="mt-3 border-t-2 border-charcoal">
      {quotes.map((quote) => (
        <li key={quote.id} className="border-b border-stone-300">
          <Link
            href={`/quotes/${quote.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:grid-cols-[6rem_minmax(0,1fr)_7rem_11rem_8rem] md:items-center md:px-3"
          >
            <span className="text-lg font-semibold">#{quote.number}</span>
            <span className="text-right text-lg font-semibold tabular-nums md:order-last">{formatMoney(quote.totalCents)}</span>
            <span className="col-span-2 min-w-0 break-words md:col-span-1">
              <span className="block">{quote.title}</span>
              {showCustomer && <span className="block text-stone-600">{quote.customerName}</span>}
            </span>
            <span>
              <QuoteBadge quote={quote} />
            </span>
            <span className="text-right text-stone-600 md:text-left">Until {formatDate(quote.expiresOn)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
