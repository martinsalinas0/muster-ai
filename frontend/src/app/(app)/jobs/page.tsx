import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Waiting } from '@/components/gate';
import { JobsPage } from './jobs-page';

export const metadata: Metadata = { title: 'Jobs' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <JobsPage />
    </Suspense>
  );
}
