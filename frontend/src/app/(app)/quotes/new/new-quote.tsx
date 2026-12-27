'use client';

import { useSearchParams } from 'next/navigation';
import { WithCustomer } from '../../[kind]/with-customer';
import { WithRequest } from '../../requests/with-request';
import { QuoteForm } from '../quote-form';

/** An empty quote, one for a customer (`?customer=`), or one filled in from a work request (`?request=`). */
export function NewQuote() {
  const params = useSearchParams();
  const requestId = params.get('request');
  const customerId = params.get('customer');
  if (!requestId && customerId) {
    return (
      <WithCustomer key={customerId} id={customerId}>
        {(customer) => <QuoteForm startCustomer={customer} />}
      </WithCustomer>
    );
  }
  if (!requestId) return <QuoteForm />;
  return (
    <WithRequest key={requestId} id={requestId}>
      {(request) => <QuoteForm request={request} />}
    </WithRequest>
  );
}
