import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { Permissions } from './permissions';

export const metadata: Metadata = { title: 'Permissions' };

export default function Page() {
  return (
    <ManagerOnly>
      <Permissions />
    </ManagerOnly>
  );
}
