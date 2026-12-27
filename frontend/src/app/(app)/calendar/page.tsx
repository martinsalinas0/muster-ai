import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StaffOnly, Waiting } from '@/components/gate';
import { JobCalendar } from './job-calendar';

export const metadata: Metadata = { title: 'Calendar' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <StaffOnly>
        <JobCalendar />
      </StaffOnly>
    </Suspense>
  );
}
