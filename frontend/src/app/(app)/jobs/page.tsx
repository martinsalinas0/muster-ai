import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StaffOnly, Waiting } from '@/components/gate';
import { JobsList } from './jobs-list';

export const metadata: Metadata = { title: 'Jobs' };

export default function Page() {
  return (
    <StaffOnly>
      <Suspense fallback={<Waiting />}>
        <JobsList />
      </Suspense>
    </StaffOnly>
  );
}
