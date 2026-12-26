'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Detail } from '@/components/detail';
import { UserOnly } from '@/components/gate';
import { InvoiceBadge } from '@/components/invoice-badge';
import { linkClass } from '@/components/ui';
import { formatDate, taxText, type FullInvoice } from '@/lib/invoices';
import { formatDay, formatMoney } from '@/lib/jobs';
import { TotalRow } from '../invoice-form';
import { WithInvoice } from '../with-invoice';
import { InvoiceActions, PrintButton } from './invoice-actions';

export function InvoiceDetails({ id }: { id: string }) {
  return <WithInvoice id={id}>{(invoice) => <Details loaded={invoice} />}</WithInvoice>;
}

const columns = 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_8rem] print:grid-cols-[minmax(0,1fr)_5rem_7rem_8rem]';

function Details({ loaded }: { loaded: FullInvoice }) {
  const [invoice, setInvoice] = useState(loaded);
  return (
    <UserOnly>
      {({ user, company }) => (
        <>
          <p className="mb-5 print:hidden">
            <Link href="/invoices" className={linkClass}>
              All invoices
            </Link>
          </p>
          <InvoiceBadge invoice={invoice} />
          <h1 className="mt-2 text-4xl">Invoice #{invoice.number}</h1>
          <p className="mt-1 text-lg break-words">From {company.name}</p>
          <div className="mt-5 print:hidden">
            {user.role === 'owner' ? <InvoiceActions invoice={invoice} onChanged={setInvoice} /> : <PrintButton />}
          </div>
          <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2 print:grid-cols-2">
            <Detail label="Bill to">
              {user.role === 'owner' ? (
                <Link href={`/customers/${invoice.customerId}`} className={linkClass}>
                  {invoice.customerName}
                </Link>
              ) : (
                invoice.customerName
              )}
              {invoice.customerAddress && <span className="block font-normal">{invoice.customerAddress}</span>}
            </Detail>
            {invoice.jobId && (
              <Detail label="Job">
                <Link href={`/jobs/${invoice.jobId}`} className={linkClass}>
                  {invoice.jobTitle}
                </Link>
              </Detail>
            )}
            <Detail label="Invoice date">{formatDate(invoice.issuedOn)}</Detail>
            <Detail label="Due date">{formatDate(invoice.dueOn)}</Detail>
            {invoice.paidAt && <Detail label="Paid">{formatDay(invoice.paidAt)}</Detail>}
            {invoice.voidedAt && <Detail label="Voided">{formatDay(invoice.voidedAt)}</Detail>}
          </dl>

          <div aria-hidden className={`mt-8 border-b-2 border-charcoal pb-2 font-semibold ${columns}`}>
            <span>Description</span>
            <span className="hidden text-right sm:block print:block">Quantity</span>
            <span className="hidden text-right sm:block print:block">Price each</span>
            <span className="text-right">Amount</span>
          </div>
          <ul>
            {invoice.items.map((item, i) => (
              <li key={i} className={`border-b border-stone-300 py-3 ${columns}`}>
                <span className="min-w-0 break-words">
                  {item.description}
                  <span className="block text-stone-600 sm:hidden print:hidden">
                    {item.quantity} at {formatMoney(item.unitPriceCents)}
                  </span>
                </span>
                <span className="hidden text-right tabular-nums sm:block print:block">{item.quantity}</span>
                <span className="hidden text-right tabular-nums sm:block print:block">{formatMoney(item.unitPriceCents)}</span>
                <span className="text-right font-semibold tabular-nums">{formatMoney(item.amountCents)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 ml-auto max-w-xs space-y-1 text-lg">
            {invoice.taxCents > 0 && (
              <>
                <TotalRow label="Subtotal" cents={invoice.subtotalCents} />
                <TotalRow label={`Tax (${taxText(invoice.taxMillipercent)}%)`} cents={invoice.taxCents} />
              </>
            )}
            <TotalRow label="Total" cents={invoice.totalCents} strong />
          </dl>
          {invoice.message && (
            <p className="mt-8 max-w-prose text-lg break-words whitespace-pre-line">{invoice.message}</p>
          )}
        </>
      )}
    </UserOnly>
  );
}
