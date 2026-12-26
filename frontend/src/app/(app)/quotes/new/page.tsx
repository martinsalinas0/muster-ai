import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { QuoteForm } from '../quote-form';

export const metadata: Metadata = { title: 'New quote' };

export default function Page() {
  return (
    <ManagerOnly>
      <QuoteForm />
    </ManagerOnly>
  );
}
