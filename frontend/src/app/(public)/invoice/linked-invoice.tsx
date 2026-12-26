'use client';

import { InvoiceView } from '@/components/invoice-view';
import { PrintButton } from '@/components/print-button';
import type { InvoiceDocument } from '@/lib/invoices';
import { WithLink } from '../with-link';

export function LinkedInvoice() {
  return (
    <WithLink<InvoiceDocument> what="invoice">
      {(invoice) => (
        <InvoiceView invoice={invoice}>
          <PrintButton />
        </InvoiceView>
      )}
    </WithLink>
  );
}
