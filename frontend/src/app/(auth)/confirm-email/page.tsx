import type { Metadata } from 'next';
import { ConfirmForm } from './confirm-form';

export const metadata: Metadata = { title: 'Confirm your login email' };

export default function Page() {
  return <ConfirmForm />;
}
