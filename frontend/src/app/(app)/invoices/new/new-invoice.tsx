'use client';

import { useSearchParams } from 'next/navigation';
import { WithJob } from '../../jobs/with-job';
import { WithQuote } from '../../quotes/with-quote';
import { InvoiceForm } from '../invoice-form';

/** An empty invoice, or one filled in from the job or quote in the address (`?job=` or `?quote=`). */
export function NewInvoice() {
  const params = useSearchParams();
  const jobId = params.get('job');
  const quoteId = params.get('quote');
  if (quoteId) {
    return (
      <WithQuote key={quoteId} id={quoteId}>
        {(quote) => <InvoiceForm quote={quote} />}
      </WithQuote>
    );
  }
  if (!jobId) return <InvoiceForm />;
  return (
    <WithJob key={jobId} id={jobId}>
      {(job) => <InvoiceForm job={job} />}
    </WithJob>
  );
}
