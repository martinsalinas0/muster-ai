import type { Metadata } from 'next';
import { InvoiceReaders } from '@/components/gate';
import { QuoteDetails } from './quote-details';

export const metadata: Metadata = { title: 'Quote' };

export default async function Page({ params }: PageProps<'/quotes/[id]'>) {
  const { id } = await params;
  return (
    <InvoiceReaders>
      <QuoteDetails key={id} id={id} />
    </InvoiceReaders>
  );
}
