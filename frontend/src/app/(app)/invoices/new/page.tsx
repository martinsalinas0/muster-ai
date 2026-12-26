import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OwnerOnly, Waiting } from '@/components/gate';
import { NewInvoice } from './new-invoice';

export const metadata: Metadata = { title: 'New invoice' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <OwnerOnly>
        <NewInvoice />
      </OwnerOnly>
    </Suspense>
  );
}
