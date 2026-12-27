import type { Metadata } from 'next';
import { StaffOnly } from '@/components/gate';
import { PlacePage } from './place-page';

export const metadata: Metadata = { title: 'Place' };

export default async function Page({ params }: PageProps<'/customers/[id]/places/[placeId]'>) {
  const { id, placeId } = await params;
  return (
    <StaffOnly>
      <PlacePage key={placeId} customerId={id} placeId={placeId} />
    </StaffOnly>
  );
}
