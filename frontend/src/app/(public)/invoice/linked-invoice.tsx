'use client';

import { InvoiceView } from '@/components/invoice-view';
import { PrintButton } from '@/components/print-button';
import type { InvoiceDocument } from '@/lib/invoices';
import { WithLink } from '../with-link';

export function LinkedInvoice() {
  return (
    <WithLink<InvoiceDocument & { companyName: string }> what="invoice">
      {(invoice) => (
        <InvoiceView invoice={invoice} companyName={invoice.companyName}>
          <PrintButton />
        </InvoiceView>
      )}
    </WithLink>
  );
}
