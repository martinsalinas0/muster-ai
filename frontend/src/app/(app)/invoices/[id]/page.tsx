import type { Metadata } from 'next';
import { InvoiceReaders } from '@/components/gate';
import { InvoiceDetails } from './invoice-details';

export const metadata: Metadata = { title: 'Invoice' };

export default async function Page({ params }: PageProps<'/invoices/[id]'>) {
  const { id } = await params;
  return (
    <InvoiceReaders>
      <InvoiceDetails key={id} id={id} />
    </InvoiceReaders>
  );
}
