'use client';

import Link from 'next/link';
import { linkClass } from '@/components/ui';
import { InvoiceForm } from '../../invoice-form';
import { WithInvoice } from '../../with-invoice';

export function EditInvoice({ id }: { id: string }) {
  return (
    <WithInvoice id={id}>
      {(invoice) =>
        invoice.status === 'draft' || invoice.status === 'sent' ? (
          <InvoiceForm invoice={invoice} />
        ) : (
          <>
            <h1 className="text-4xl">This invoice cannot be edited</h1>
            <p className="mt-3 mb-5 text-lg">
              {invoice.status === 'paid' ? 'It is paid. Mark it as unpaid first.' : 'It is void.'}
            </p>
            <Link href={`/invoices/${invoice.id}`} className={linkClass}>
              Back to the invoice
            </Link>
          </>
        )
      }
    </WithInvoice>
  );
}
