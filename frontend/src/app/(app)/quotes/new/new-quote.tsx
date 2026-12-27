'use client';

import { useSearchParams } from 'next/navigation';
import { WithRequest } from '../../requests/with-request';
import { QuoteForm } from '../quote-form';

/** An empty quote, or one filled in from a work request (`?request=`). */
export function NewQuote() {
  const requestId = useSearchParams().get('request');
  if (!requestId) return <QuoteForm />;
  return (
    <WithRequest key={requestId} id={requestId}>
      {(request) => <QuoteForm request={request} />}
    </WithRequest>
  );
}
