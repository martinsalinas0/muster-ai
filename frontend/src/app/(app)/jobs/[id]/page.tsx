import type { Metadata } from 'next';
import { StaffOnly } from '@/components/gate';
import { JobDetails } from './job-details';

export const metadata: Metadata = { title: 'Job' };

export default async function Page({ params }: PageProps<'/jobs/[id]'>) {
  const { id } = await params;
  return (
    <StaffOnly>
      <JobDetails key={id} id={id} />
    </StaffOnly>
  );
}
