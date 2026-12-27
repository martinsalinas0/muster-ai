'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { linkClass } from '@/components/ui';
import { findClashes, type Clash } from '@/lib/clashes';
import { findAway } from '@/lib/days-off';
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

/** Names who is away on the days of the job. */
function AwayNotice({ away, children }: { away: string[]; children?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
      <p className="text-lg font-semibold">Away on these days</p>
      <ul className="mt-2 space-y-1">
        {away.map((text, i) => (
          <li key={i} className="break-words">
            {text}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

/** What to look at before saving a job. */
export function WarningNotices({ warnings: { clashes, expired, away } }: { warnings: Warnings }) {
  return (
    <>
      {clashes.length > 0 && (
        <ClashNotice clashes={clashes}>
          <p className="mt-2">Change the time or the person, or save it as it is.</p>
        </ClashNotice>
      )}
      {away.length > 0 && (
        <AwayNotice away={away}>
          <p className="mt-2">Change the time or the person, or save it as it is.</p>
        </AwayNotice>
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

const NOTHING: Pick<Warnings, 'clashes' | 'away'> = { clashes: [], away: [] };

/** The clash and days off warnings on a job's page. Says nothing if it cannot be checked. */
export function JobClashes({ job }: { job: Job }) {
  const { id, scheduledStart, scheduledEnd, assignedEmployeeId, contractorId } = job;
  const over = isOver(job.status);
  const [{ clashes, away }, setFound] = useState(NOTHING);

  useEffect(() => {
    let current = true;
    const booking = { id, scheduledStart, scheduledEnd, assignedEmployeeId, contractorId };
    const found = over ? Promise.resolve(NOTHING) : Promise.all([findClashes(booking), findAway(booking)]).then(([clashes, away]) => ({ clashes, away }));
    found.then(
      (all) => current && setFound(all),
      () => current && setFound(NOTHING),
    );
    return () => {
      current = false;
    };
  }, [id, over, scheduledStart, scheduledEnd, assignedEmployeeId, contractorId]);

  if (clashes.length === 0 && away.length === 0) return null;
  return (
    <div className="mt-5 space-y-4">
      {clashes.length > 0 && <ClashNotice clashes={clashes} />}
      {away.length > 0 && <AwayNotice away={away} />}
    </div>
  );
}
