import type { Metadata } from 'next';
import { StaffOnly } from '@/components/gate';
import { EditJob } from './edit-job';

export const metadata: Metadata = { title: 'Edit job' };

export default async function Page({ params }: PageProps<'/jobs/[id]/edit'>) {
  const { id } = await params;
  return (
    <StaffOnly>
      <EditJob key={id} id={id} />
    </StaffOnly>
  );
}
