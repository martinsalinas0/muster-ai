import type { Metadata } from 'next';
import { EditEquipment } from './edit-equipment';

export const metadata: Metadata = { title: 'Edit equipment' };

export default async function Page({ params }: PageProps<'/equipment/[id]/edit'>) {
  const { id } = await params;
  return <EditEquipment key={id} id={id} />;
}
