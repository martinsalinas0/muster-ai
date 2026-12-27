'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { linkClass } from '@/components/ui';
import { findClashes, type Clash } from '@/lib/clashes';
import type { Warnings } from '@/lib/job-warnings';
import { formatSchedule, isOver, type Job } from '@/lib/jobs';

/** Names the jobs that someone is already on at the same time. */
export function ClashNotice({ clashes, children }: { clashes: Clash[]; children?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
      <p className="text-lg font-semibold">Booked twice at the same time</p>
      <ul className="mt-2 space-y-1">
        {clashes.map(({ job, who }) => (
          <li key={job.id} className="break-words">
            {who}:{' '}
            <Link href={`/jobs/${job.id}`} target="_blank" className={linkClass}>
              {job.title}
            </Link>
            , {formatSchedule(job.scheduledStart, job.scheduledEnd)}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

/** What to look at before saving a job. */
export function WarningNotices({ warnings: { clashes, expired } }: { warnings: Warnings }) {
  return (
    <>
      {clashes.length > 0 && (
        <ClashNotice clashes={clashes}>
          <p className="mt-2">Change the time or the person, or save it as it is.</p>
        </ClashNotice>
      )}
      {expired.length > 0 && (
        <div role="alert" className="rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
          <p className="text-lg font-semibold">The contractor&apos;s paperwork</p>
          <ul className="mt-2 space-y-1">
            {expired.map((problem, i) => (
              <li key={i}>{problem}</li>
            ))}
          </ul>
          <p className="mt-2">Choose someone else, or save it as it is.</p>
        </div>
      )}
    </>
  );
}

/** The clash warning on a job's page. Says nothing if it cannot be checked. */
export function JobClashes({ job }: { job: Job }) {
  const { id, scheduledStart, scheduledEnd, assignedEmployeeId, contractorId } = job;
  const over = isOver(job.status);
  const [clashes, setClashes] = useState<Clash[]>([]);

  useEffect(() => {
    let current = true;
    const found = over
      ? Promise.resolve([])
      : findClashes({ id, scheduledStart, scheduledEnd, assignedEmployeeId, contractorId });
    found.then(
      (list) => current && setClashes(list),
      () => current && setClashes([]),
    );
    return () => {
      current = false;
    };
  }, [id, over, scheduledStart, scheduledEnd, assignedEmployeeId, contractorId]);

  return clashes.length > 0 ? (
    <div className="mt-5">
      <ClashNotice clashes={clashes} />
    </div>
  ) : null;
}
