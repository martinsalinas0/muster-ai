'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { FullQuote } from '@/lib/quotes';

export function WithQuote({ id, children }: { id: string; children: (quote: FullQuote) => ReactNode }) {
  return (
    <WithRecord<FullQuote>
      path={`/quotes/${encodeURIComponent(id)}`}
      missing="Quote not found"
      back={{ href: '/quotes', label: 'All quotes' }}
    >
      {children}
    </WithRecord>
  );
}
