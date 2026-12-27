import type { Metadata } from 'next';
import { OwnEquipment } from './own-equipment';

export const metadata: Metadata = { title: 'Equipment' };

export default function Page() {
  return <OwnEquipment />;
}
