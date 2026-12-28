import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { CallbacksPage } from './callbacks-page';

export const metadata: Metadata = { title: 'Callbacks' };

export default function Page() {
  return (
    <ManagerOnly>
      <CallbacksPage />
    </ManagerOnly>
  );
}
