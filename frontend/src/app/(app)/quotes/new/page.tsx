import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ManagerOnly, Waiting } from '@/components/gate';
import { NewQuote } from './new-quote';

export const metadata: Metadata = { title: 'New quote' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <ManagerOnly>
        <NewQuote />
      </ManagerOnly>
    </Suspense>
  );
}
