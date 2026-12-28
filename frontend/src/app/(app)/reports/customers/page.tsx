import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { CustomersReportPage } from './customers-report-page';

export const metadata: Metadata = { title: 'Customers report' };

export default function Page() {
  return (
    <ManagerOnly>
      <CustomersReportPage />
    </ManagerOnly>
  );
}
