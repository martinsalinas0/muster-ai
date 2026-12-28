import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ManagerOnly, Waiting } from '@/components/gate';
import { ContractorPayPage } from './contractor-pay-page';

export const metadata: Metadata = { title: 'Contractor pay' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <ManagerOnly>
        <ContractorPayPage />
      </ManagerOnly>
    </Suspense>
  );
}
