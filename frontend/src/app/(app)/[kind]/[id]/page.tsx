import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StaffOnly } from '@/components/gate';
import { KINDS, isKind } from '@/lib/people';
import { PersonDetails } from './person-details';

export async function generateMetadata({ params }: PageProps<'/[kind]/[id]'>): Promise<Metadata> {
  const { kind } = await params;
  return isKind(kind) ? { title: KINDS[kind].title } : {};
}

export default async function Page({ params }: PageProps<'/[kind]/[id]'>) {
  const { kind, id } = await params;
  if (!isKind(kind)) notFound();
  return (
    <StaffOnly>
      <PersonDetails key={id} kind={kind} id={id} />
    </StaffOnly>
  );
}
