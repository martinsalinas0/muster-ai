'use client';

import { useSearchParams } from 'next/navigation';
import { WithRequest } from '../../requests/with-request';
import { readSlot } from '@/lib/calendar';
import { JobForm } from '../job-form';

/** An empty job, at a time from the calendar, or filled in from a work request (`?request=`). */
export function NewJob() {
  const params = useSearchParams();
  const requestId = params.get('request');
  if (!requestId) return <JobForm slot={readSlot(params)} />;
  return (
    <WithRequest key={requestId} id={requestId}>
      {(request) => <JobForm request={request} />}
    </WithRequest>
  );
}
