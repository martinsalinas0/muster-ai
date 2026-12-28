import type { Metadata } from 'next';
import { StaffOnly } from '@/components/gate';
import { ReportPage } from './report-page';

export const metadata: Metadata = { title: 'Job report' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <StaffOnly>
      <ReportPage id={id} />
    </StaffOnly>
  );
}
