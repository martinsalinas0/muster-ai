'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { Person } from '@/lib/people';

/** The customer that a new job or quote is for (`?customer=`). */
export function WithCustomer({ id, children }: { id: string; children: (customer: Person) => ReactNode }) {
  return (
    <WithRecord<Person>
      path={`/customers/${encodeURIComponent(id)}`}
      missing="This customer was not found"
      back={{ href: '/customers', label: 'All customers' }}
    >
      {children}
    </WithRecord>
  );
}
