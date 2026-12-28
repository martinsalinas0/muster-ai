import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { MoneyPage } from './money-page';

export const metadata: Metadata = { title: 'Money in' };

export default function Page() {
  return (
    <ManagerOnly>
      <MoneyPage />
    </ManagerOnly>
  );
}
