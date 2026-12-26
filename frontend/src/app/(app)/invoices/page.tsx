import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InvoiceReaders, Waiting } from '@/components/gate';
import { InvoicesList } from './invoices-list';

export const metadata: Metadata = { title: 'Invoices' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <InvoiceReaders>
        <InvoicesList />
      </InvoiceReaders>
    </Suspense>
  );
}
