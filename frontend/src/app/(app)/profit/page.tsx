import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { ProfitPage } from './profit-page';

export const metadata: Metadata = { title: 'Profit' };

export default function Page() {
  return (
    <ManagerOnly>
      <ProfitPage />
    </ManagerOnly>
  );
}
