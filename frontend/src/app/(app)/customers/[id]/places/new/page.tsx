import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { PlaceForm } from '../place-form';

export const metadata: Metadata = { title: 'New place' };

export default async function Page({ params }: PageProps<'/customers/[id]/places/new'>) {
  const { id } = await params;
  return (
    <ManagerOnly>
      <PlaceForm key={id} customerId={id} />
    </ManagerOnly>
  );
}
