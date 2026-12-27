import type { Metadata } from 'next';
import { EquipmentDetails } from './equipment-details';

export const metadata: Metadata = { title: 'Equipment' };

export default async function Page({ params }: PageProps<'/equipment/[id]'>) {
  const { id } = await params;
  return <EquipmentDetails key={id} id={id} />;
}
