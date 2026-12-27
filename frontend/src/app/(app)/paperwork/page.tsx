import type { Metadata } from 'next';
import { OwnPapers } from './own-papers';

export const metadata: Metadata = { title: 'Paperwork' };

export default function Page() {
  return <OwnPapers />;
}
