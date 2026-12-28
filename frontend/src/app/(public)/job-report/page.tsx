import type { Metadata } from 'next';
import { LinkedReport } from './linked-report';

export const metadata: Metadata = { title: 'Job report' };

export default function Page() {
  return <LinkedReport />;
}
