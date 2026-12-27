import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { ExportPage } from './export-page';

export const metadata: Metadata = { title: 'Export' };

export default function Page() {
  return (
    <ManagerOnly>
      <ExportPage />
    </ManagerOnly>
  );
}
