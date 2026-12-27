import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OperatorOnly, Waiting } from '@/components/gate';
import { CompanyRequestsList } from './company-requests-list';

export const metadata: Metadata = { title: 'Company requests' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <OperatorOnly>
        <CompanyRequestsList />
      </OperatorOnly>
    </Suspense>
  );
}
