'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Address } from '@/components/address';
import { Detail, None } from '@/components/detail';
import { UserOnly, isManager } from '@/components/gate';
import { PlaceContact } from '@/components/place-details';
import { StatusBadge } from '@/components/status-badge';
import { buttonClass, linkClass } from '@/components/ui';
import { placeName } from '@/lib/places';
import { formatDay, formatMoney, formatSchedule, formatTime, repeatText, type Job } from '@/lib/jobs';
import type { Kind } from '@/lib/people';
import { WithJob } from '../with-job';
import { JobCallbacks } from './job-callbacks';
import { JobChecklist } from './job-checklist';
import { JobCosts } from './job-costs';
import { JobEquipment } from './job-equipment';
import { JobClashes } from '../clash-notice';
import { JobActions } from './job-actions';
import { JobHistory } from './job-history';
import { JobInvoices } from './job-invoices';
import { JobPhotos } from './job-photos';
import { JobProblems } from './job-problems';
import { JobNotes } from './job-notes';
import { JobSupplies } from './job-supplies';
import { VisitEmails } from './visit-emails';

function PersonLink({ kind, id, name }: { kind: Kind; id: string | null; name: string | null }) {
  if (!id) return <None>Not assigned</None>;
  return (
    <Link href={`/${kind}/${id}`} className={linkClass}>
      {name ?? 'Unknown'}
    </Link>
  );
}

export function JobDetails({ id }: { id: string }) {
  return <WithJob id={id}>{(job) => <Details loaded={job} />}</WithJob>;
}

function Details({ loaded }: { loaded: Job }) {
  const [job, setJob] = useState(loaded);
  const [photosAdded, setPhotosAdded] = useState(0);
  return (
    <>
      <p className="mb-5">
        <Link href="/jobs" className={linkClass}>
          All jobs
        </Link>
      </p>
      <StatusBadge status={job.status} />
      <h1 className="mt-2 text-4xl break-words">{job.title}</h1>
      <JobActions job={job} onChanged={setJob} />
      <VisitEmails job={job} onChanged={setJob} />
      {job.status === 'completed' && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={`/jobs/${job.id}/report`} className={buttonClass('secondary')}>
            Job report
          </Link>
          <p className="text-stone-600">
            {job.reportEmailedAt ? `Emailed to the customer: ${formatTime(job.reportEmailedAt)}` : 'Show the customer what was done.'}
          </p>
        </div>
      )}
      <JobProblems jobId={job.id} canResolve onPhoto={() => setPhotosAdded((n) => n + 1)} />
      <JobClashes job={job} />
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
        <Detail label="Customer">
          <PersonLink kind="customers" id={job.customerId} name={job.customerName} />
        </Detail>
        <Detail label="Price">
          {job.amountCents === null ? <None>Not set</None> : formatMoney(job.amountCents)}
        </Detail>
        <Detail label="Scheduled">
          {formatSchedule(job.scheduledStart, job.scheduledEnd) ?? <None>Not scheduled</None>}
        </Detail>
        <Detail label="Address">
          {placeName(job.place?.label) && <span className="block">{job.place!.label}</span>}
          <Address address={job.serviceAddress} />
        </Detail>
        <PlaceContact place={job.place} />
        <Detail label="Employee">
          <PersonLink kind="employees" id={job.assignedEmployeeId} name={job.assignedEmployeeName} />
        </Detail>
        <Detail label="Contractor">
          <PersonLink kind="contractors" id={job.contractorId} name={job.contractorName} />
        </Detail>
        {job.crew.length > 0 && (
          <Detail label="Also on this job">
            {job.crew.map(({ kind, id, name }) => (
              <span key={id} className="block">
                <PersonLink kind={`${kind}s`} id={id} name={name} />
              </span>
            ))}
          </Detail>
        )}
        {(job.repeat || job.nextJobId) && (
          <Detail label="Repeats">
            {job.repeat ? repeatText(job.repeat) : 'Yes'}
            {job.nextJobId && (
              <>
                {', '}
                <Link href={`/jobs/${job.nextJobId}`} className={linkClass}>
                  next job
                </Link>
              </>
            )}
          </Detail>
        )}
        {job.callbackOfId && (
          <Detail label="Callback for">
            <Link href={`/jobs/${job.callbackOfId}`} className={linkClass}>
              {job.callbackOfTitle ?? 'An earlier job'}
            </Link>
          </Detail>
        )}
        <Detail label="Created">{formatDay(job.createdAt)}</Detail>
        {job.completedAt && <Detail label="Completed">{formatDay(job.completedAt)}</Detail>}
      </dl>
      <h2 className="mt-8 text-2xl">Description</h2>
      <p className="mt-2 max-w-prose text-lg break-words whitespace-pre-line">
        {job.description ?? <span className="text-stone-600">None</span>}
      </p>
      <JobCallbacks key={`callbacks ${job.status}`} job={job} />
      <JobChecklist jobId={job.id} canChange />
      <JobSupplies jobId={job.id} />
      <JobEquipment jobId={job.id} customerId={job.customerId} placeId={job.placeId} />
      <UserOnly>
        {({ user }) =>
          isManager(user) && (
            <>
              <JobInvoices jobId={job.id} />
              {/* A new price changes the profit. */}
              <JobCosts key={job.amountCents} job={job} />
            </>
          )
        }
      </UserOnly>
      <JobPhotos key={`photos ${photosAdded}`} jobId={job.id} customerId={job.customerId} />
      <JobNotes job={job} />
      {/* Any change to the job adds to it. */}
      <JobHistory key={job.updatedAt} jobId={job.id} />
    </>
  );
}
