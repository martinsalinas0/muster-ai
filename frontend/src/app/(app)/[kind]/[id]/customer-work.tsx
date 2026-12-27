'use client';

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { NotePager } from '@/components/note-pager';
import { StatusBadge } from '@/components/status-badge';
import { buttonClass } from '@/components/ui';
import type { Invoice } from '@/lib/invoices';
import { formatSchedule, workersOf, type Job, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import type { Quote } from '@/lib/quotes';
import { useLoad } from '@/lib/use-load';
import { InvoiceRows } from '../../invoices/invoices-list';
import { QuoteRows } from '../../quotes/quotes-list';

/** A customer's jobs, and for owners and admins their quotes and invoices, newest first. */
export function CustomerWork({ customerId, seesMoney }: { customerId: string; seesMoney: boolean }) {
  return (
    <>
      <WorkList<Job> what="jobs" title="Jobs" path={`/jobs?customerId=${customerId}`} add={{ label: 'New job', href: `/jobs/new?customer=${customerId}` }}>
        {(jobs) => <JobRows jobs={jobs} />}
      </WorkList>
      {seesMoney && (
        <>
          <WorkList<Quote> what="quotes" title="Quotes" path={`/quotes?customerId=${customerId}`} add={{ label: 'New quote', href: `/quotes/new?customer=${customerId}` }}>
            {(quotes) => <QuoteRows quotes={quotes} showCustomer={false} />}
          </WorkList>
          <WorkList<Invoice> what="invoices" title="Invoices" path={`/invoices?customerId=${customerId}`} add={{ label: 'Statement', href: `/customers/${customerId}/statement` }}>
            {(invoices) => <InvoiceRows invoices={invoices} showCustomer={false} />}
          </WorkList>
        </>
      )}
    </>
  );
}

interface ListProps<T> {
  what: 'jobs' | 'quotes' | 'invoices' | 'places';
  title: string;
  /** What to list, in the API. */
  path: string;
  /** A button next to the title. */
  add?: { label: string; href: string };
  children: (items: T[]) => ReactNode;
}

/** A short list inside a page, a few at a time. */
export function WorkList<T>({ what, title, path, add, children }: ListProps<T>) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}pageSize=5&page=${page}`);
  const total = data?.pagination.total ?? 0;
  return (
    <section aria-labelledby={`customer-${what}`} className="mt-8 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={heading} id={`customer-${what}`} tabIndex={-1} className="text-2xl outline-none">
          {title}
          {total > 0 && <span className="ml-2 text-stone-600">{total}</span>}
        </h2>
        {add && (
          <Link href={add.href} className={buttonClass('secondary')}>
            {add.label}
          </Link>
        )}
      </div>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : total === 0 ? (
        <p className="mt-2 text-lg text-stone-600">No {what} yet.</p>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          {children(data.items)}
          <NotePager
            what={what}
            pagination={data.pagination}
            onTurn={(to) => {
              setPage(to);
              heading.current?.focus();
            }}
          />
        </div>
      )}
    </section>
  );
}

export function JobRows({ jobs }: { jobs: Job[] }) {
  return (
    <ul className="mt-3 border-t-2 border-charcoal">
      {jobs.map((job) => (
        <li key={job.id} className="border-b border-stone-300">
          <Link
            href={`/jobs/${job.id}`}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:px-3"
          >
            <span className="min-w-0 flex-1 basis-60 break-words">
              <span className="block text-lg font-semibold">{job.title}</span>
              <span className="block text-stone-600">
                {[formatSchedule(job.scheduledStart, null) ?? 'Not scheduled', workersOf(job) || 'Not assigned'].join(', ')}
              </span>
            </span>
            <StatusBadge status={job.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
