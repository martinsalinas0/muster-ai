import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { ChecklistsPage } from './checklists-page';

export const metadata: Metadata = { title: 'Checklists' };

export default function Page() {
  return (
    <ManagerOnly>
      <ChecklistsPage />
    </ManagerOnly>
  );
}
