import type { ReactNode } from 'react';
import { formatDate, paymentText, taxText, type InvoiceDocument } from '@/lib/invoices';
import { formatDay, formatMoney } from '@/lib/jobs';
import { Detail } from './detail';
import { CompanyLines, Logo } from './company-lines';
import { InvoiceBadge } from './invoice-badge';

interface Props {
  invoice: InvoiceDocument;
  /** The names as links, for those who can open them. */
  customer?: ReactNode;
  job?: ReactNode;
  /** Buttons under the title. Not printed. */
  children?: ReactNode;
}

const columns =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_8rem] print:grid-cols-[minmax(0,1fr)_5rem_7rem_8rem]';

/** An invoice as everyone sees it, on screen and on paper. */
export function InvoiceView({ invoice, customer, job, children }: Props) {
  const deposit = Math.max(0, (invoice.depositCents ?? 0) - invoice.paidCents);
  const mixedTax = invoice.taxMillipercent > 0 && invoice.items.some((item) => !item.taxable);
  return (
    <>
      <Logo company={invoice.company} />
      <InvoiceBadge invoice={invoice} />
      <h1 className="mt-2 text-4xl">Invoice #{invoice.number}</h1>
      <div className="mt-5 print:hidden">{children}</div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2 print:grid-cols-2">
        <Detail label="From">
          <CompanyLines company={invoice.company} />
        </Detail>
        <Detail label="Bill to">
          {customer || invoice.customerName}
          {invoice.customerAddress && <span className="block font-normal">{invoice.customerAddress}</span>}
        </Detail>
        {invoice.jobTitle && <Detail label="Job">{job ?? invoice.jobTitle}</Detail>}
        <Detail label="Invoice date">{formatDate(invoice.issuedOn)}</Detail>
        <Detail label="Due date">{formatDate(invoice.dueOn)}</Detail>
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
              {mixedTax && !item.taxable && <span className="block text-stone-600">Not taxed</span>}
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
        {invoice.payments.map((payment, i) => (
          <TotalRow key={i} label={`Paid ${formatDate(payment.receivedOn)}`} note={paymentText(payment)} cents={-payment.amountCents} />
        ))}
        {invoice.payments.length > 0 && (
          <TotalRow label="Amount due" cents={invoice.totalCents - invoice.paidCents} strong />
        )}
        {deposit > 0 && invoice.status !== 'void' && <TotalRow label="Deposit to start" cents={deposit} />}
      </dl>
      {invoice.message && <p className="mt-8 max-w-prose text-lg break-words whitespace-pre-line">{invoice.message}</p>}
    </>
  );
}

export function TotalRow({ label, note, cents, strong }: { label: string; note?: string; cents: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? 'border-t-2 border-charcoal pt-1 text-xl font-bold' : ''}`}>
      <dt className="min-w-0 break-words">
        {label}
        {note && <span className="block text-base text-stone-600">{note}</span>}
      </dt>
      <dd className="tabular-nums">{formatMoney(cents)}</dd>
    </div>
  );
}
