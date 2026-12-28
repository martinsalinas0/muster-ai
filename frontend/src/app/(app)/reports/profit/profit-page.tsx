'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { linkClass } from '@/components/ui';
import type { Range } from '@/lib/exports';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { gapsText, jobsText, monthText, profitPath, type CustomerProfit, type JobProfit, type ProfitReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Figures, RangedReport, Row, Rows } from '../parts';

/** What completed jobs made. For owners and admins. */
export function ProfitPage() {
  return (
    <RangedReport
      title="Profit"
      about="The price of the jobs completed on these days, minus the costs you entered on them, whether or not they were invoiced. Your employees' pay is not counted."
    >
      {(range) => <Report range={range} />}
    </RangedReport>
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
      <Figures>
        <Detail label="Jobs">{totals.jobs}</Detail>
        <Detail label="Price">{formatMoney(totals.priceCents)}</Detail>
        <Detail label="Costs">{formatMoney(totals.costCents)}</Detail>
        <Detail label={totals.profitCents < 0 ? 'Loss' : 'Profit'}>
          <Made cents={totals.profitCents} />
        </Detail>
      </Figures>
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
                <ProfitRow key={month.month} name={monthText(month.month)} sums={month} detail={jobsText(month.jobs)} />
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

interface RowProps {
  name: ReactNode;
  detail: string;
  sums: { priceCents: number; costCents: number; profitCents: number };
}

function ProfitRow({ name, detail, sums }: RowProps) {
  return (
    <Row
      name={name}
      detail={`${detail}. Price ${formatMoney(sums.priceCents)}, costs ${formatMoney(sums.costCents)}`}
      value={<Made cents={sums.profitCents} />}
    />
  );
}

function JobRows({ title, jobs }: { title: string; jobs: JobProfit[] }) {
  if (jobs.length === 0) return null;
  return (
    <Rows title={title}>
      {jobs.map((job) => (
        <ProfitRow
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
        <ProfitRow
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
