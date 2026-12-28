import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { OwedPage } from './owed-page';

export const metadata: Metadata = { title: 'Who owes you' };

export default function Page() {
  return (
    <ManagerOnly>
      <OwedPage />
    </ManagerOnly>
  );
}
