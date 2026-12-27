import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { EditPlace } from '../../place-form';

export const metadata: Metadata = { title: 'Edit place' };

export default async function Page({ params }: PageProps<'/customers/[id]/places/[placeId]/edit'>) {
  const { id, placeId } = await params;
  return (
    <ManagerOnly>
      <EditPlace key={placeId} customerId={id} placeId={placeId} />
    </ManagerOnly>
  );
}
