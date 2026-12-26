'use client';

import Link from 'next/link';
import { useState } from 'react';
import { UserOnly, isManager } from '@/components/gate';
import { InvoiceView } from '@/components/invoice-view';
import { PrintButton } from '@/components/print-button';
import { linkClass } from '@/components/ui';
import type { FullInvoice } from '@/lib/invoices';
import { WithInvoice } from '../with-invoice';
import { InvoiceActions } from './invoice-actions';
import { Payments } from './payments';

export function InvoiceDetails({ id }: { id: string }) {
  return <WithInvoice id={id}>{(invoice) => <Details loaded={invoice} />}</WithInvoice>;
}

function Details({ loaded }: { loaded: FullInvoice }) {
  const [invoice, setInvoice] = useState(loaded);
  return (
    <UserOnly>
      {({ user }) => (
        <>
          <p className="mb-5 print:hidden">
            <Link href="/invoices" className={linkClass}>
              All invoices
            </Link>
          </p>
          <InvoiceView
            invoice={invoice}
            customer={
              isManager(user) && (
                <Link href={`/customers/${invoice.customerId}`} className={linkClass}>
                  {invoice.customerName}
                </Link>
              )
            }
            job={
              <Link href={`/jobs/${invoice.jobId}`} className={linkClass}>
                {invoice.jobTitle}
              </Link>
            }
          >
            {isManager(user) ? <InvoiceActions invoice={invoice} onChanged={setInvoice} /> : <PrintButton />}
          </InvoiceView>
          {isManager(user) && <Payments invoice={invoice} onChanged={setInvoice} />}
        </>
      )}
    </UserOnly>
  );
}
