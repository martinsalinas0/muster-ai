import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StaffOnly, Waiting } from '@/components/gate';
import { ShoppingPage } from './shopping-page';

export const metadata: Metadata = { title: 'Shopping list' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <StaffOnly>
        <ShoppingPage />
      </StaffOnly>
    </Suspense>
  );
}
