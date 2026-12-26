'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { StatusBadge } from '@/components/status-badge';
import { linkClass } from '@/components/ui';
import { formatDay, formatMoney, formatSchedule, type Job } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-stone-600">{label}</dt>
      <dd className="text-lg font-semibold break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

const None = ({ children }: { children: ReactNode }) => <span className="font-normal text-stone-600">{children}</span>;

export function JobDetails({ id }: { id: string }) {
  const { data: job, error, reload } = useLoad<Job>(`/jobs/${encodeURIComponent(id)}`);

  const back = (
    <p className="mb-5">
      <Link href="/jobs" className={linkClass}>
        All jobs
      </Link>
    </p>
  );

  // A malformed id in the address is refused with 400.
  if (error && (error.status === 404 || error.status === 400)) {
    return (
      <>
        <h1 className="text-4xl">Job not found</h1>
        <p className="mt-3 mb-5 text-lg">It may have been deleted, or the address may be wrong.</p>
        {back}
      </>
    );
  }
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!job) return <Waiting />;

  return (
    <>
      {back}
      <StatusBadge status={job.status} />
      <h1 className="mt-2 text-4xl break-words">{job.title}</h1>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
        <Detail label="Customer">{job.customerName}</Detail>
        <Detail label="Price">
          {job.amountCents === null ? <None>Not set</None> : formatMoney(job.amountCents)}
        </Detail>
        <Detail label="Scheduled">
          {formatSchedule(job.scheduledStart, job.scheduledEnd) ?? <None>Not scheduled</None>}
        </Detail>
        <Detail label="Address">{job.serviceAddress ?? <None>None</None>}</Detail>
        <Detail label="Employee">{job.assignedEmployeeName ?? <None>Not assigned</None>}</Detail>
        <Detail label="Contractor">{job.contractorName ?? <None>None</None>}</Detail>
        <Detail label="Created">{formatDay(job.createdAt)}</Detail>
        {job.completedAt && <Detail label="Completed">{formatDay(job.completedAt)}</Detail>}
      </dl>
      <h2 className="mt-8 text-2xl">Description</h2>
      <p className="mt-2 max-w-prose text-lg break-words whitespace-pre-line">
        {job.description ?? <span className="text-stone-600">None</span>}
      </p>
    </>
  );
}
