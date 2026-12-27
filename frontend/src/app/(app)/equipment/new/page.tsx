import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Waiting } from '@/components/gate';
import { NewEquipment } from './new-equipment';

export const metadata: Metadata = { title: 'New equipment' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <NewEquipment />
    </Suspense>
  );
}
