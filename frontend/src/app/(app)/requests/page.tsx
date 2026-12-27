import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InvoiceReaders, Waiting } from '@/components/gate';
import { RequestsList } from './requests-list';

export const metadata: Metadata = { title: 'Requests' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <InvoiceReaders>
        <RequestsList />
      </InvoiceReaders>
    </Suspense>
  );
}
