import type { Metadata } from 'next';
import { LinkedQuote } from './linked-quote';

export const metadata: Metadata = { title: 'Quote' };

export default function Page() {
  return <LinkedQuote />;
}
