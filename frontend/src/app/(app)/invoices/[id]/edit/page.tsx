import type { Metadata } from 'next';
import { OwnerOnly } from '@/components/gate';
import { EditInvoice } from './edit-invoice';

export const metadata: Metadata = { title: 'Edit invoice' };

export default async function Page({ params }: PageProps<'/invoices/[id]/edit'>) {
  const { id } = await params;
  return (
    <OwnerOnly>
      <EditInvoice key={id} id={id} />
    </OwnerOnly>
  );
}
