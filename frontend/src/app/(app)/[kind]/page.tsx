import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { StaffOnly, Waiting } from '@/components/gate';
import { KINDS, isKind } from '@/lib/people';
import { PeopleList } from './people-list';

export async function generateMetadata({ params }: PageProps<'/[kind]'>): Promise<Metadata> {
  const { kind } = await params;
  return isKind(kind) ? { title: KINDS[kind].title } : {};
}

export default async function Page({ params }: PageProps<'/[kind]'>) {
  const { kind } = await params;
  if (!isKind(kind)) notFound();
  return (
    <StaffOnly>
      <Suspense fallback={<Waiting />}>
        <PeopleList key={kind} kind={kind} />
      </Suspense>
    </StaffOnly>
  );
}
