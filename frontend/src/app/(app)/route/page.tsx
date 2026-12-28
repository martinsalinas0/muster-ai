import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Waiting } from '@/components/gate';
import { RoutePage } from './route-page';

export const metadata: Metadata = { title: 'Route' };

export default function Page() {
  return (
    <Suspense fallback={<Waiting />}>
      <RoutePage />
    </Suspense>
  );
}
