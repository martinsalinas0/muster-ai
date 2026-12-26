import type { Metadata } from 'next';
import { StaffOnly } from '@/components/gate';
import { JobForm } from '../job-form';

export const metadata: Metadata = { title: 'New job' };

export default function Page() {
  return (
    <StaffOnly>
      <JobForm />
    </StaffOnly>
  );
}
