'use client';

import { useSearchParams } from 'next/navigation';
import { WithCustomer } from '../../[kind]/with-customer';
import { WithRequest } from '../../requests/with-request';
import { readSlot } from '@/lib/calendar';
import { JobForm } from '../job-form';
import { WithJob } from '../with-job';

/** An empty job, one for a customer (`?customer=`) and perhaps one of their places (`&place=`), at a time from the calendar, or filled in from a work request (`?request=`) or from a job to put right (`?callback=`). */
export function NewJob() {
  const params = useSearchParams();
  const requestId = params.get('request');
  const customerId = params.get('customer');
  const callbackId = params.get('callback');
  if (callbackId) {
    return (
      <WithJob key={callbackId} id={callbackId}>
        {(first) => <JobForm callbackFor={first} />}
      </WithJob>
    );
  }
  if (!requestId && customerId) {
    return (
      <WithCustomer key={customerId} id={customerId}>
        {(customer) => <JobForm startCustomer={customer} startPlaceId={params.get('place') ?? undefined} />}
      </WithCustomer>
    );
  }
  if (!requestId) return <JobForm slot={readSlot(params)} />;
  return (
    <WithRequest key={requestId} id={requestId}>
      {(request) => <JobForm request={request} />}
    </WithRequest>
  );
}
