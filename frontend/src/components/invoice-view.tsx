import type { ReactNode } from 'react';
import { formatDate, paymentText, taxText, type InvoiceDocument } from '@/lib/invoices';
import { formatDay } from '@/lib/jobs';
import { Detail } from './detail';
import { CompanyLines, Logo } from './company-lines';
import { InvoiceBadge } from './invoice-badge';
import { LineTable, TotalRow } from './line-table';

interface Props {
  invoice: InvoiceDocument;
  /** The names as links, for those who can open them. */
  customer?: ReactNode;
  job?: ReactNode;
  /** Buttons under the title. Not printed. */
  children?: ReactNode;
}

/** An invoice as everyone sees it, on screen and on paper. */
export function InvoiceView({ invoice, customer, job, children }: Props) {
  const deposit = Math.max(0, (invoice.depositCents ?? 0) - invoice.paidCents);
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
        {invoice.workAddress && <Detail label="Work at">{invoice.workAddress}</Detail>}
        {invoice.jobTitle && <Detail label="Job">{job ?? invoice.jobTitle}</Detail>}
        <Detail label="Invoice date">{formatDate(invoice.issuedOn)}</Detail>
        <Detail label="Due date">{formatDate(invoice.dueOn)}</Detail>
        {invoice.voidedAt && <Detail label="Voided">{formatDay(invoice.voidedAt)}</Detail>}
      </dl>

      <LineTable items={invoice.items} taxMillipercent={invoice.taxMillipercent} />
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
