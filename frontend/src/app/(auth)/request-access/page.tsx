import type { Metadata } from 'next';
import { AccessForm } from './access-form';

export const metadata: Metadata = { title: 'Request access' };

export default function Page() {
  return <AccessForm />;
}
