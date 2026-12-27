import type { ReactNode } from 'react';
import { formatDate, taxText } from '@/lib/invoices';
import { formatDay } from '@/lib/jobs';
import { quoteStatusNames, shownQuoteStatus, type Quote, type QuoteDocument, type ShownQuoteStatus } from '@/lib/quotes';
import { CompanyLines, Logo } from './company-lines';
import { Detail } from './detail';
import { LineTable, TotalRow } from './line-table';

const colors: Record<ShownQuoteStatus, string> = {
  draft: 'bg-orange-100 text-orange-900',
  sent: 'bg-sky-100 text-sky-900',
  expired: 'bg-stone-200 text-stone-700',
  accepted: 'bg-green-100 text-green-900',
  declined: 'bg-red-700 text-white',
};

export function QuoteBadge({ quote }: { quote: Pick<Quote, 'status' | 'expiresOn'> }) {
  const status = shownQuoteStatus(quote);
  return (
    <span className={`inline-block rounded-sm px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${colors[status]}`}>
      {quoteStatusNames[status]}
    </span>
  );
}

interface Props {
  quote: QuoteDocument;
  /** The customer's name as a link, for those who can open it. */
  customer?: ReactNode;
  /** A link to the job it became. */
  job?: ReactNode;
  /** Buttons under the title. Not printed. */
  children?: ReactNode;
}

/** A quote as everyone sees it, on screen and on paper. */
export function QuoteView({ quote, customer, job, children }: Props) {
  return (
    <>
      <Logo company={quote.company} />
      <QuoteBadge quote={quote} />
      <h1 className="mt-2 text-4xl break-words">
        Quote #{quote.number}: {quote.title}
      </h1>
      <div className="mt-5 print:hidden">{children}</div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2 print:grid-cols-2">
        <Detail label="From">
          <CompanyLines company={quote.company} />
        </Detail>
        <Detail label="For">
          {customer || quote.customerName}
          {quote.customerAddress && <span className="block font-normal">{quote.customerAddress}</span>}
        </Detail>
        {quote.workAddress && <Detail label="Work at">{quote.workAddress}</Detail>}
        <Detail label="Quote date">{formatDate(quote.issuedOn)}</Detail>
        <Detail label="Valid until">{formatDate(quote.expiresOn)}</Detail>
        {quote.answeredAt && <Detail label={quoteStatusNames[quote.status]}>{formatDay(quote.answeredAt)}</Detail>}
        {job && <Detail label="Job">{job}</Detail>}
      </dl>
      <LineTable items={quote.items} taxMillipercent={quote.taxMillipercent} />
      <dl className="mt-4 ml-auto max-w-xs space-y-1 text-lg">
        {quote.taxCents > 0 && (
          <>
            <TotalRow label="Subtotal" cents={quote.subtotalCents} />
            <TotalRow label={`Tax (${taxText(quote.taxMillipercent)}%)`} cents={quote.taxCents} />
          </>
        )}
        <TotalRow label="Total" cents={quote.totalCents} strong />
        {quote.depositCents !== null && <TotalRow label="Deposit to start" cents={quote.depositCents} />}
      </dl>
      {quote.message && <p className="mt-8 max-w-prose text-lg break-words whitespace-pre-line">{quote.message}</p>}
    </>
  );
}
