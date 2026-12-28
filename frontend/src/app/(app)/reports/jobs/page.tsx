import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { JobsReportPage } from './jobs-report-page';

export const metadata: Metadata = { title: 'Jobs report' };

export default function Page() {
  return (
    <ManagerOnly>
      <JobsReportPage />
    </ManagerOnly>
  );
}
