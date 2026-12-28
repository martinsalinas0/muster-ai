'use client';

import Link from 'next/link';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { linkClass } from '@/components/ui';
import type { Range } from '@/lib/exports';
import { formatDay, formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { calledBackText, countText, monthText, reportPath, shareText, type CalledBack, type CallbacksReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Figures, RangedReport, Row, Rows } from '../parts';

/** How often work had to be put right. For owners and admins. */
export function CallbacksPage() {
  return (
    <RangedReport
      title="Callbacks"
      about="The jobs completed on these days, and how many needed a return visit since then to put something right. Cancelled callbacks are left out."
    >
      {(range) => <Report range={range} />}
    </RangedReport>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<CallbacksReport>(reportPath('callbacks', range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, months, employees, contractors, jobs } = data;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <Figures>
        <Detail label="Jobs completed">{totals.jobs}</Detail>
        <Detail label="Needed a callback">
          {totals.calledBack}
          {totals.jobs > 0 && ` (${shareText(totals)})`}
        </Detail>
        <Detail label="Callbacks">{totals.callbacks}</Detail>
        <Detail label="Cost of callbacks">{formatMoney(totals.costCents)}</Detail>
      </Figures>
      <p className="mt-3 text-sm text-stone-600">
        The cost is what you entered under Costs and profit on the callbacks. Your employees&apos; pay is not counted.
        {totals.priceCents > 0 && ` You charged ${formatMoney(totals.priceCents)} for them.`}
      </p>
      {totals.calledBack === 0 ? (
        <p className="mt-6 text-lg text-stone-600">
          {totals.jobs === 0 ? 'No jobs were completed on these days.' : 'No job from these days needed a callback.'}
        </p>
      ) : (
        <>
          <Rows title="By month">
            {months
              .filter(({ jobs: done }) => done > 0)
              .map((month) => (
                <Row key={month.month} name={monthText(month.month)} detail={calledBackText(month)} value={shareText(month)} />
              ))}
          </Rows>
          <People title="Employees on those jobs" kind="employees" people={employees} />
          <People title="Contractors on those jobs" kind="contractors" people={contractors} />
          <Rows title="Jobs that needed a callback">
            {jobs.map((job) => (
              <Row
                key={job.id}
                name={
                  <Link href={`/jobs/${job.id}`} className={linkClass}>
                    {job.title}
                  </Link>
                }
                detail={`${job.customerName}, completed ${formatDay(job.completedAt)}. ${countText(job.callbacks, 'callback')}`}
                value={formatMoney(job.costCents)}
              />
            ))}
          </Rows>
          {totals.calledBack > jobs.length && <p className="mt-3 text-stone-600">Only the latest {jobs.length} are listed.</p>}
        </>
      )}
    </div>
  );
}

function People({ title, kind, people }: { title: string; kind: 'employees' | 'contractors'; people: (CalledBack & { id: string; name: string })[] }) {
  if (people.length === 0) return null;
  return (
    <Rows title={title}>
      {people.map((person) => (
        <Row
          key={person.id}
          name={
            <Link href={`/${kind}/${person.id}`} className={linkClass}>
              {person.name}
            </Link>
          }
          detail={calledBackText(person)}
          value={shareText(person)}
        />
      ))}
    </Rows>
  );
}
