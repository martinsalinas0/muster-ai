'use client';

import Link from 'next/link';
import { Problem } from '@/components/gate';
import { StatusBadge } from '@/components/status-badge';
import { buttonClass, linkClass } from '@/components/ui';
import { formatSchedule, type Job, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

/** The return visits to put this job right, and a button to book one. For staff. */
export function JobCallbacks({ job }: { job: Job }) {
  const first = job.callbackOfId ?? job.id;
  const { data, error, reload } = useLoad<Page<Job>>(`/jobs?callbackOfId=${first}&pageSize=100`);
  // On a callback, the others that went back to the same job.
  const visits = data?.items.filter(({ id }) => id !== job.id) ?? [];
  if (job.status !== 'completed' && visits.length === 0 && !error) return null;
  return (
    <section aria-labelledby="callbacks" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 id="callbacks" className="text-2xl">
        {job.callbackOfId ? 'Other callbacks for the first job' : 'Callbacks'}
      </h2>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : visits.length === 0 ? (
        data && <p className="mt-2 text-lg text-stone-600">None. If something has to be put right, book a callback.</p>
      ) : (
        <ul className="mt-3 border-t border-stone-300">
          {visits.map((visit) => (
            <li key={visit.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-stone-300 py-3">
              <span className="min-w-0 break-words">
                <Link href={`/jobs/${visit.id}`} className={`text-lg ${linkClass}`}>
                  {visit.title}
                </Link>
                <span className="block text-stone-600">{formatSchedule(visit.scheduledStart, visit.scheduledEnd) ?? 'Not scheduled'}</span>
              </span>
              <StatusBadge status={visit.status} />
            </li>
          ))}
        </ul>
      )}
      {job.status === 'completed' && (
        <Link href={`/jobs/new?callback=${first}`} className={`mt-4 inline-block ${buttonClass('secondary')}`}>
          Book a callback
        </Link>
      )}
    </section>
  );
}
