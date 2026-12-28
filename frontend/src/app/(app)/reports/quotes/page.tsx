import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { QuotesReportPage } from './quotes-report-page';

export const metadata: Metadata = { title: 'Quotes report' };

export default function Page() {
  return (
    <ManagerOnly>
      <QuotesReportPage />
    </ManagerOnly>
  );
}
