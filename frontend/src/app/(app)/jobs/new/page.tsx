import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StaffOnly, Waiting } from '@/components/gate';
import { NewJob } from './new-job';

export const metadata: Metadata = { title: 'New job' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <StaffOnly>
        <NewJob />
      </StaffOnly>
    </Suspense>
  );
}
