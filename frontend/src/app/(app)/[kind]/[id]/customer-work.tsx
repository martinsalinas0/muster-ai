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
      <List<Job> what="jobs" title="Jobs" add="New job" customerId={customerId}>
        {(jobs) => <JobRows jobs={jobs} />}
      </List>
      {seesMoney && (
        <>
          <List<Quote> what="quotes" title="Quotes" add="New quote" customerId={customerId}>
            {(quotes) => <QuoteRows quotes={quotes} showCustomer={false} />}
          </List>
          <List<Invoice> what="invoices" title="Invoices" add="Statement" addHref={`/customers/${customerId}/statement`} customerId={customerId}>
            {(invoices) => <InvoiceRows invoices={invoices} showCustomer={false} />}
          </List>
        </>
      )}
    </>
  );
}

interface ListProps<T> {
  what: 'jobs' | 'quotes' | 'invoices';
  title: string;
  /** The label of a button that starts one for this customer, or opens `addHref`. */
  add: string;
  addHref?: string;
  customerId: string;
  children: (items: T[]) => ReactNode;
}

function List<T>({ what, title, customerId, add, addHref = `/${what}/new?customer=${customerId}`, children }: ListProps<T>) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<Page<T>>(`/${what}?customerId=${customerId}&pageSize=5&page=${page}`);
  const total = data?.pagination.total ?? 0;
  return (
    <section aria-labelledby={`customer-${what}`} className="mt-8 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={heading} id={`customer-${what}`} tabIndex={-1} className="text-2xl outline-none">
          {title}
          {total > 0 && <span className="ml-2 text-stone-600">{total}</span>}
        </h2>
        <Link href={addHref} className={buttonClass('secondary')}>
          {add}
        </Link>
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

function JobRows({ jobs }: { jobs: Job[] }) {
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
