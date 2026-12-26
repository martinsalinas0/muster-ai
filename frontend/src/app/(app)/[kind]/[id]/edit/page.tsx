import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StaffOnly } from '@/components/gate';
import { KINDS, isKind } from '@/lib/people';
import { PersonFormPage } from '../../person-form';

export async function generateMetadata({ params }: PageProps<'/[kind]/[id]/edit'>): Promise<Metadata> {
  const { kind } = await params;
  return isKind(kind) ? { title: `Edit ${KINDS[kind].one}` } : {};
}

export default async function Page({ params }: PageProps<'/[kind]/[id]/edit'>) {
  const { kind, id } = await params;
  if (!isKind(kind)) notFound();
  return (
    <StaffOnly>
      <PersonFormPage key={id} kind={kind} id={id} />
    </StaffOnly>
  );
}
