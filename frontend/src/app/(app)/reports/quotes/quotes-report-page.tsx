'use client';

import Link from 'next/link';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { MonthChart } from '@/components/month-chart';
import { linkClass } from '@/components/ui';
import type { Range } from '@/lib/exports';
import { formatDate } from '@/lib/invoices';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { countText, daysText, monthText, outcomeText, reportPath, yesText, type QuotesReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Bars, Figures, RangedReport, Row, Rows } from '../parts';

/** How many quotes got a yes or a no, and for how much. For owners and admins. */
export function QuotesReportPage() {
  return (
    <RangedReport title="Quotes report" about="What became of the quotes you sent with a quote date on these days. Drafts are not counted.">
      {(range) => <Report range={range} />}
    </RangedReport>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<QuotesReport>(reportPath('quotes', range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, outcomes, months, waiting } = data;
  const stillWaiting = outcomes.find(({ outcome }) => outcome === 'waiting')!.quotes;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <Figures>
        <Detail label="Quotes sent">{totals.quotes}</Detail>
        <Detail label="Worth">{formatMoney(totals.cents)}</Detail>
        <Detail label="Said yes">{yesText(outcomes)}</Detail>
        <Detail label="Average time to answer">{daysText(totals.averageDays)}</Detail>
      </Figures>
      {totals.quotes === 0 ? (
        <p className="mt-6 text-lg text-stone-600">No quotes were sent on these days.</p>
      ) : (
        <>
          <p className="mt-3 text-stone-600">Said yes counts only the quotes that got an answer.</p>
          <Bars
            title="What became of them"
            rows={outcomes.map(({ outcome, quotes, cents }) => ({
              key: outcome,
              name: outcomeText[outcome],
              detail: countText(quotes, 'quote'),
              size: cents,
              value: formatMoney(cents),
            }))}
          />
          <MonthChart
            title="Each month"
            months={months.map(({ month }) => month)}
            series={[
              { label: 'Sent', values: months.map(({ quotes }) => quotes) },
              { label: 'Accepted', values: months.map(({ accepted }) => accepted) },
            ]}
            format={String}
            least={4}
          />
          <Rows title="By month">
            {months
              .filter(({ quotes }) => quotes > 0)
              .map(({ month, quotes, accepted }) => (
                <Row key={month} name={monthText(month)} detail={`${quotes} sent`} value={`${accepted} accepted`} />
              ))}
          </Rows>
          {waiting.length > 0 && (
            <Rows title="Still waiting for an answer">
              {waiting.map((quote) => (
                <Row
                  key={quote.id}
                  name={
                    <Link href={`/quotes/${quote.id}`} className={linkClass}>
                      Quote #{quote.number}: {quote.title}
                    </Link>
                  }
                  detail={`${quote.customerName}, valid until ${formatDate(quote.expiresOn)}`}
                  value={formatMoney(quote.cents)}
                />
              ))}
            </Rows>
          )}
          {stillWaiting > waiting.length && (
            <p className="mt-3 text-stone-600">
              These are the {waiting.length} that run out first, of {stillWaiting}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
