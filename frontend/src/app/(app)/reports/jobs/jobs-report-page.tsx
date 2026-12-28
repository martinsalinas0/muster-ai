'use client';

import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { MonthChart } from '@/components/month-chart';
import type { Range } from '@/lib/exports';
import { messageFor } from '@/lib/messages';
import { daysText, jobsReportPath, monthText, type JobsReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Figures, RangedReport, Row, Rows } from '../parts';

/** How many jobs came in, got done, and were called off. For owners and admins. */
export function JobsReportPage() {
  return (
    <RangedReport
      title="Jobs report"
      about="How many jobs were added, completed, and cancelled on these days. A job added in one month can be completed in another."
    >
      {(range) => <Report range={range} />}
    </RangedReport>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, loading, reload } = useLoad<JobsReport>(jobsReportPath(range));
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, months } = data;
  const some = (counts: typeof totals | (typeof months)[number]) => counts.added + counts.completed + counts.cancelled > 0;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <Figures>
        <Detail label="Added">{totals.added}</Detail>
        <Detail label="Completed">{totals.completed}</Detail>
        <Detail label="Cancelled">{totals.cancelled}</Detail>
        <Detail label="Average time to finish">{daysText(totals.averageDays)}</Detail>
      </Figures>
      <p className="mt-3 text-stone-600">The time to finish runs from the day a job was added to the day it was completed.</p>
      {!some(totals) ? (
        <p className="mt-6 text-lg text-stone-600">No jobs were added, completed, or cancelled on these days.</p>
      ) : (
        <>
          <MonthChart
            title="Each month"
            months={months.map(({ month }) => month)}
            series={[
              { label: 'Added', values: months.map((month) => month.added) },
              { label: 'Completed', values: months.map((month) => month.completed) },
            ]}
            format={String}
            least={4}
          />
          <Rows title="By month">
            {months.filter(some).map((month) => (
              <Row
                key={month.month}
                name={monthText(month.month)}
                detail={`${month.added} added, ${month.cancelled} cancelled`}
                value={`${month.completed} completed`}
              />
            ))}
          </Rows>
        </>
      )}
    </div>
  );
}
