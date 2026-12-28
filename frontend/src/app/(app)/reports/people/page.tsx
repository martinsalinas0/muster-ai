import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { PeoplePage } from './people-page';

export const metadata: Metadata = { title: 'Your people' };

export default function Page() {
  return (
    <ManagerOnly>
      <PeoplePage />
    </ManagerOnly>
  );
}
