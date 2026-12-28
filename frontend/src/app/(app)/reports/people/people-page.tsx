'use client';

import Link from 'next/link';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { linkClass } from '@/components/ui';
import type { Range } from '@/lib/exports';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { jobsText, reportPath, type PeopleReport, type Worker } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Bars, Figures, RangedReport } from '../parts';

/** The jobs each employee and contractor finished. For owners and admins. */
export function PeoplePage() {
  return (
    <RangedReport
      title="Your people"
      about="The jobs completed on these days, by who was on them. When more than one person was on a job, each of them gets the job and its full price."
    >
      {(range) => <Report range={range} />}
    </RangedReport>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<PeopleReport>(reportPath('people', range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, employees, contractors } = data;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <Figures>
        <Detail label="Jobs completed">{totals.jobs}</Detail>
        <Detail label="Price">{formatMoney(totals.priceCents)}</Detail>
        <Detail label="Employees on them">{employees.length}</Detail>
        <Detail label="Contractors on them">{contractors.length}</Detail>
      </Figures>
      {totals.withNobody > 0 && (
        <p className="mt-3 border-l-4 border-stone-300 pl-4">
          {jobsText(totals.withNobody)} had nobody assigned, so nobody gets {totals.withNobody === 1 ? 'it' : 'them'} below.
        </p>
      )}
      {totals.withoutPrice > 0 && (
        <p className="mt-3 border-l-4 border-stone-300 pl-4">
          {jobsText(totals.withoutPrice)} had no price and {totals.withoutPrice === 1 ? 'counts' : 'count'} as $0.
        </p>
      )}
      {totals.jobs === 0 && <p className="mt-6 text-lg text-stone-600">No jobs were completed on these days.</p>}
      <Workers title="Employees" kind="employees" workers={employees} />
      <Workers title="Contractors" kind="contractors" workers={contractors} />
    </div>
  );
}

function Workers({ title, kind, workers }: { title: string; kind: 'employees' | 'contractors'; workers: Worker[] }) {
  if (workers.length === 0) return null;
  return (
    <Bars
      title={title}
      rows={workers.map(({ id, name, jobs, priceCents }) => ({
        key: id,
        name: (
          <Link href={`/${kind}/${id}`} className={linkClass}>
            {name}
          </Link>
        ),
        detail: formatMoney(priceCents),
        size: jobs,
        value: jobsText(jobs),
      }))}
    />
  );
}
