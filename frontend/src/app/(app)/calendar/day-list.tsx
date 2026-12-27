import Link from 'next/link';
import { StatusBadge } from '@/components/status-badge';
import { byDay, parseDate, rangeTitle, type CalendarJob } from '@/lib/calendar';
import { formatSchedule } from '@/lib/jobs';

/** The calendar as a list, one heading for each day that has jobs. */
export function DayList({ jobs, from }: { jobs: CalendarJob[]; from: Date }) {
  if (jobs.length === 0) return <p className="border-l-4 border-stone-300 px-4 py-2 text-lg">No jobs in these two weeks.</p>;
  return byDay(jobs, from).map(({ day, jobs: list }) => (
    <section key={day} aria-labelledby={`day-${day}`} className="mb-6">
      <h3 id={`day-${day}`} className="border-b-2 border-charcoal pb-1 text-lg font-semibold">
        {rangeTitle('day', parseDate(day)!)}
      </h3>
      <ul>
        {list.map(({ job, workers }) => (
          <li key={job.id} className="border-b border-stone-300">
            <Link
              href={`/jobs/${job.id}`}
              className="flex items-start justify-between gap-4 px-1 py-3 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:px-3"
            >
              <span className="min-w-0 break-words">
                <span className="block text-lg leading-snug font-semibold">{job.title}</span>
                <span className="block">{formatSchedule(job.scheduledStart, job.scheduledEnd)}</span>
                <span className="block text-stone-600">
                  {job.customerName}, {workers || 'not assigned'}
                </span>
              </span>
              <StatusBadge status={job.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  ));
}
