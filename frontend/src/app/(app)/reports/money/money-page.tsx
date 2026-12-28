'use client';

import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { MonthChart } from '@/components/month-chart';
import type { Range } from '@/lib/exports';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { countText, methodText, moneyPath, monthText, wholeDollars, type MoneyReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Figures, RangedReport, Row, Rows } from '../parts';

/** What was billed and what came in. For owners and admins. */
export function MoneyPage() {
  return (
    <RangedReport
      title="Money in"
      about="What you billed, by invoice date, and what you got paid, by the day you received it. Drafts and void invoices are not counted."
    >
      {(range) => <Report range={range} />}
    </RangedReport>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<MoneyReport>(moneyPath(range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, months, methods } = data;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <Figures>
        <Detail label="Billed">{formatMoney(totals.billedCents)}</Detail>
        <Detail label="Paid to you">{formatMoney(totals.receivedCents)}</Detail>
        <Detail label="Invoices">{totals.invoices}</Detail>
        <Detail label="Tax billed">{formatMoney(totals.taxCents)}</Detail>
      </Figures>
      {totals.invoices === 0 && totals.payments === 0 ? (
        <p className="mt-6 text-lg text-stone-600">Nothing was billed or paid on these days.</p>
      ) : (
        <>
          <MonthChart
            title="Each month"
            months={months.map(({ month }) => month)}
            series={[
              { label: 'Billed', values: months.map((month) => month.billedCents) },
              { label: 'Paid to you', values: months.map((month) => month.receivedCents) },
            ]}
            format={wholeDollars}
            least={10_000}
          />
          <Rows title="By month">
            {months
              .filter((month) => month.billedCents > 0 || month.receivedCents > 0)
              .map((month) => (
                <Row
                  key={month.month}
                  name={monthText(month.month)}
                  detail={`Billed ${formatMoney(month.billedCents)}`}
                  value={`${formatMoney(month.receivedCents)} paid`}
                />
              ))}
          </Rows>
          {methods.length > 0 && (
            <Rows title="How customers paid">
              {methods.map(({ method, payments, receivedCents }) => (
                <Row key={method} name={methodText(method)} detail={countText(payments, 'payment')} value={formatMoney(receivedCents)} />
              ))}
            </Rows>
          )}
        </>
      )}
    </div>
  );
}
