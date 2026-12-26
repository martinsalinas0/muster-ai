'use client';

import { useSearchParams } from 'next/navigation';
import { WithJob } from '../../jobs/with-job';
import { InvoiceForm } from '../invoice-form';

/** An empty invoice, or one filled in from the job in the address (`?job=`). */
export function NewInvoice() {
  const jobId = useSearchParams().get('job');
  if (!jobId) return <InvoiceForm />;
  return (
    <WithJob key={jobId} id={jobId}>
      {(job) => <InvoiceForm job={job} />}
    </WithJob>
  );
}
