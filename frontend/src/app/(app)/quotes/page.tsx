import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InvoiceReaders, Waiting } from '@/components/gate';
import { QuotesList } from './quotes-list';

export const metadata: Metadata = { title: 'Quotes' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <InvoiceReaders>
        <QuotesList />
      </InvoiceReaders>
    </Suspense>
  );
}
