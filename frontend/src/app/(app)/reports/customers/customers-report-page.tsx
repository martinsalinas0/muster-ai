'use client';

import Link from 'next/link';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { MonthChart } from '@/components/month-chart';
import { linkClass } from '@/components/ui';
import type { Range } from '@/lib/exports';
import { formatDay, formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { countText, monthText, reportPath, type CustomersReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Bars, Figures, RangedReport, Row, Rows } from '../parts';

/** Who brings in the most, who is new, and who has gone quiet. For owners and admins. */
export function CustomersReportPage() {
  return (
    <RangedReport
      title="Customers report"
      about="Who you billed the most on these days, by invoice date, and who is new. Drafts and void invoices are not counted."
    >
      {(range) => <Report range={range} />}
    </RangedReport>
  );
}

const link = ({ id, name }: { id: string; name: string }) => (
  <Link href={`/customers/${id}`} className={linkClass}>
    {name}
  </Link>
);

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<CustomersReport>(reportPath('customers', range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, months, best, quiet } = data;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <Figures>
        <Detail label="New customers">{totals.added}</Detail>
        <Detail label="Customers billed">{totals.billedCustomers}</Detail>
        <Detail label="Billed">{formatMoney(totals.billedCents)}</Detail>
        <Detail label="All customers">{totals.customers}</Detail>
      </Figures>
      {best.length === 0 ? (
        <p className="mt-6 text-lg text-stone-600">Nobody was billed on these days.</p>
      ) : (
        <Bars
          title={totals.billedCustomers > best.length ? `The ${best.length} you billed the most` : 'Who you billed the most'}
          rows={best.map((customer) => ({
            key: customer.id,
            name: link(customer),
            detail: countText(customer.invoices, 'invoice'),
            size: customer.billedCents,
            value: formatMoney(customer.billedCents),
          }))}
        />
      )}
      {totals.added > 0 && (
        <>
          <MonthChart
            title="New customers each month"
            months={months.map(({ month }) => month)}
            series={[{ label: 'New customers', values: months.map(({ added }) => added) }]}
            format={String}
            least={4}
          />
          <Rows title="By month">
            {months
              .filter(({ added }) => added > 0)
              .map(({ month, added }) => (
                <Row key={month} name={monthText(month)} value={`${added} new`} />
              ))}
          </Rows>
        </>
      )}
      <section className="mt-8">
        <h2 className="text-2xl">No work in {quiet.days} days</h2>
        <p className="mt-1 text-stone-600">
          As of today, whatever the dates above. Their last job was completed over {quiet.days} days ago, and nothing is coming up.
        </p>
        {quiet.items.length === 0 ? (
          <p className="mt-3 text-lg">Nobody has gone quiet.</p>
        ) : (
          <ul className="mt-2 border-t-2 border-charcoal">
            {quiet.items.map((customer) => (
              <Row key={customer.id} name={link(customer)} detail={`Last job ${formatDay(customer.lastJobAt)}`} />
            ))}
          </ul>
        )}
        {quiet.total > quiet.items.length && (
          <p className="mt-3 text-stone-600">
            These are the {quiet.items.length} you saw most recently, of {quiet.total}.
          </p>
        )}
      </section>
    </div>
  );
}
