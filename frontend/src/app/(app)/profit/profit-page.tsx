'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { DateRange } from '@/components/date-range';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { linkClass } from '@/components/ui';
import { rangeOf, rangeProblem, type Range } from '@/lib/exports';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { gapsText, jobsText, monthText, profitPath, type CustomerProfit, type JobProfit, type ProfitReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';

/** What completed jobs made. For owners and admins. */
export function ProfitPage() {
  const [range, setRange] = useState(() => rangeOf('this-year'));
  // Half-typed dates keep the last report on the page.
  const [shown, setShown] = useState(range);

  function change(next: Range) {
    setRange(next);
    if (!rangeProblem(next)) setShown(next);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Profit</h1>
      <p className="mt-2 text-stone-600">
        The price of the jobs completed on these days, minus the costs you entered on them, whether or not they were
        invoiced. Your employees&apos; pay is not counted.
      </p>
      <DateRange range={range} onChange={change} />
      <Report range={shown} />
    </div>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<ProfitReport>(profitPath(range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, months, jobs, customers } = data;
  const gaps = gapsText(totals);
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 tabular-nums sm:grid-cols-4">
        <Detail label="Jobs">{totals.jobs}</Detail>
        <Detail label="Price">{formatMoney(totals.priceCents)}</Detail>
        <Detail label="Costs">{formatMoney(totals.costCents)}</Detail>
        <Detail label={totals.profitCents < 0 ? 'Loss' : 'Profit'}>
          <Made cents={totals.profitCents} />
        </Detail>
      </dl>
      {gaps.map((gap) => (
        <p key={gap} className="mt-3 border-l-4 border-stone-300 pl-4">
          {gap}
        </p>
      ))}
      {totals.jobs === 0 ? (
        <p className="mt-6 text-lg text-stone-600">No jobs with a price were completed on these days.</p>
      ) : (
        <>
          <Rows title="By month">
            {months
              .filter((month) => month.jobs > 0)
              .map((month) => (
                <Row key={month.month} name={monthText(month.month)} sums={month} detail={jobsText(month.jobs)} />
              ))}
          </Rows>
          <JobRows title="Jobs that made the most" jobs={jobs.best} />
          <JobRows title="Jobs that lost money" jobs={jobs.worst} />
          <CustomerRows title="Customers who made you the most" customers={customers.best} />
          <CustomerRows title="Customers who lost you money" customers={customers.worst} />
        </>
      )}
    </div>
  );
}

function Made({ cents }: { cents: number }) {
  return cents < 0 ? (
    <span className="text-red-700">-{formatMoney(-cents)}</span>
  ) : (
    <span className="text-green-800">{formatMoney(cents)}</span>
  );
}

function Rows({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-2xl">{title}</h2>
      <ul className="mt-2 border-t-2 border-charcoal">{children}</ul>
    </section>
  );
}

interface RowProps {
  name: ReactNode;
  detail: string;
  sums: { priceCents: number; costCents: number; profitCents: number };
}

function Row({ name, detail, sums }: RowProps) {
  return (
    <li className="flex items-baseline justify-between gap-4 border-b border-stone-300 py-3">
      <span className="min-w-0 break-words">
        <span className="block text-lg font-semibold">{name}</span>
        <span className="block text-stone-600 tabular-nums">
          {detail}. Price {formatMoney(sums.priceCents)}, costs {formatMoney(sums.costCents)}
        </span>
      </span>
      <span className="text-lg font-semibold tabular-nums">
        <Made cents={sums.profitCents} />
      </span>
    </li>
  );
}

function JobRows({ title, jobs }: { title: string; jobs: JobProfit[] }) {
  if (jobs.length === 0) return null;
  return (
    <Rows title={title}>
      {jobs.map((job) => (
        <Row
          key={job.id}
          name={
            <Link href={`/jobs/${job.id}`} className={linkClass}>
              {job.title}
            </Link>
          }
          detail={job.customerName}
          sums={job}
        />
      ))}
    </Rows>
  );
}

function CustomerRows({ title, customers }: { title: string; customers: CustomerProfit[] }) {
  if (customers.length === 0) return null;
  return (
    <Rows title={title}>
      {customers.map((customer) => (
        <Row
          key={customer.id}
          name={
            <Link href={`/customers/${customer.id}`} className={linkClass}>
              {customer.name}
            </Link>
          }
          detail={jobsText(customer.jobs)}
          sums={customer}
        />
      ))}
    </Rows>
  );
}
