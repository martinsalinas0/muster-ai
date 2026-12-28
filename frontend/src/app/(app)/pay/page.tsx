import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Waiting } from '@/components/gate';
import { OwnPayPage } from './own-pay';

export const metadata: Metadata = { title: 'Your pay' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <OwnPayPage />
    </Suspense>
  );
}
