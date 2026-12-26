'use client';

import Link from 'next/link';
import { Problem, Waiting } from '@/components/gate';
import { buttonClass, linkClass } from '@/components/ui';
import type { Invoice } from '@/lib/invoices';
import type { Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import type { Quote } from '@/lib/quotes';
import { useLoad } from '@/lib/use-load';
import { InvoiceRows } from '../../invoices/invoices-list';

/** The job's invoices and a way to make one, filled in from its quote if it has one. For owners and admins. */
export function JobInvoices({ jobId }: { jobId: string }) {
  const { data, error, reload } = useLoad<Page<Invoice>>(`/invoices?jobId=${jobId}&pageSize=100`);
  const quotes = useLoad<Page<Quote>>(`/quotes?jobId=${jobId}`);
  const quote = quotes.data?.items[0];
  return (
    <section aria-labelledby="invoices" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="invoices" className="text-2xl">
          Invoices
        </h2>
        {!quotes.loading && (
          <Link
            href={quote ? `/invoices/new?quote=${quote.id}` : `/invoices/new?job=${jobId}`}
            className={buttonClass('secondary')}
          >
            Create invoice
          </Link>
        )}
      </div>
      {quote && (
        <p className="mt-2 text-lg">
          From{' '}
          <Link href={`/quotes/${quote.id}`} className={linkClass}>
            quote #{quote.number}
          </Link>
          , which fills in a new invoice.
        </p>
      )}
      {quotes.error && <Problem message={messageFor(quotes.error)} retry={quotes.reload} />}
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.items.length === 0 ? (
        <p className="mt-2 text-lg text-stone-600">None for this job yet.</p>
      ) : (
        <InvoiceRows invoices={data.items} showCustomer={false} />
      )}
    </section>
  );
}
