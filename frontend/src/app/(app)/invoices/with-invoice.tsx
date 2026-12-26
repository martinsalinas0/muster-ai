'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { FullInvoice } from '@/lib/invoices';

export function WithInvoice({ id, children }: { id: string; children: (invoice: FullInvoice) => ReactNode }) {
  return (
    <WithRecord<FullInvoice>
      path={`/invoices/${encodeURIComponent(id)}`}
      missing="Invoice not found"
      back={{ href: '/invoices', label: 'All invoices' }}
    >
      {children}
    </WithRecord>
  );
}
