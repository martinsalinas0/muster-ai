import type { Metadata } from 'next';
import { LinkedInvoice } from './linked-invoice';

export const metadata: Metadata = { title: 'Invoice' };

export default function Page() {
  return <LinkedInvoice />;
}
