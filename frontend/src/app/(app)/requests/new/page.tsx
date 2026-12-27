import type { Metadata } from 'next';
import { NewRequest } from './new-request';

export const metadata: Metadata = { title: 'Request work' };

export default function Page() {
  return <NewRequest />;
}
