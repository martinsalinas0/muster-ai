'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Address } from '@/components/address';
import { Detail, None } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { PhoneLink } from '@/components/phone-link';
import { PlaceContact } from '@/components/place-details';
import { StatusBadge } from '@/components/status-badge';
import { linkClass } from '@/components/ui';
import type { User } from '@/lib/api';
import { formatDay, formatMoney, formatSchedule, formatTime, workersOf, type Page, type SharedJob } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { placeName } from '@/lib/places';
import type { SharedNote } from '@/lib/notes';
import { useLoad } from '@/lib/use-load';
import { WithJob } from '../with-job';
import { JobChecklist } from './job-checklist';
import { JobEquipment } from './job-equipment';
import { CustomerPhotos, JobPhotos } from './job-photos';
import { JobProblems } from './job-problems';
import { NotePager } from '@/components/note-pager';
import { StatusMenu } from './status-menu';
import { VisitEmails } from './visit-emails';

/** A job as its customer or contractor sees it. The API leaves out the rest. */
export function SharedJobDetails({ id, role }: { id: string; role: User['role'] }) {
  return <WithJob<SharedJob> id={id}>{(job) => <Details loaded={job} role={role} />}</WithJob>;
}

function Details({ loaded, role }: { loaded: SharedJob; role: User['role'] }) {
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
      {role === 'contractor' && (
        <div className="mt-5 space-y-4">
          <StatusMenu job={job} onChanged={setJob} />
          <VisitEmails job={job} onChanged={setJob} onTheWayOnly />
          <JobProblems jobId={job.id} onPhoto={() => setPhotosAdded((n) => n + 1)} />
        </div>
      )}
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
        {role === 'contractor' ? (
          <>
            <Detail label="Customer">{job.customerName ?? <None>Unknown</None>}</Detail>
            {job.customerPhone !== undefined && (
              <Detail label="Customer phone">
                {job.customerPhone ? <PhoneLink phone={job.customerPhone} /> : <None>None</None>}
              </Detail>
            )}
            {job.customerEmail !== undefined && (
              <Detail label="Customer email">
                {job.customerEmail ? (
                  <a href={`mailto:${encodeURIComponent(job.customerEmail)}`} className={linkClass}>
                    {job.customerEmail}
                  </a>
                ) : (
                  <None>None</None>
                )}
              </Detail>
            )}
            {job.customerAddress !== undefined && (
              <Detail label="Customer address">
                <Address address={job.customerAddress} />
              </Detail>
            )}
          </>
        ) : (
          <>
            <Detail label="Who is coming">{workersOf(job) || <None>Not decided yet</None>}</Detail>
            <Detail label="Price">
              {job.amountCents == null ? <None>Not set</None> : formatMoney(job.amountCents)}
            </Detail>
          </>
        )}
        <Detail label="Scheduled">
          {formatSchedule(job.scheduledStart, job.scheduledEnd) ?? <None>Not scheduled</None>}
        </Detail>
        <Detail label="Address">
          {placeName(job.place?.label) && <span className="block">{job.place!.label}</span>}
          {role === 'contractor' ? <Address address={job.serviceAddress} /> : (job.serviceAddress ?? <None>None</None>)}
        </Detail>
        <PlaceContact place={job.place} />
        {job.completedAt && <Detail label="Completed">{formatDay(job.completedAt)}</Detail>}
      </dl>
      <h2 className="mt-8 text-2xl">Description</h2>
      <p className="mt-2 max-w-prose text-lg break-words whitespace-pre-line">
        {job.description ?? <None>None</None>}
      </p>
      {role === 'contractor' && (
        <>
          <JobChecklist jobId={job.id} />
          <JobEquipment jobId={job.id} />
        </>
      )}
      {role === 'contractor' ? <JobPhotos key={photosAdded} jobId={job.id} /> : <CustomerPhotos jobId={job.id} />}
      <Notes jobId={job.id} />
    </>
  );
}

/** The notes shared with the reader, newest first. */
function Notes({ jobId }: { jobId: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<Page<SharedNote>>(`/jobs/${jobId}/notes?page=${page}`);

  return (
    <section aria-labelledby="notes" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 ref={heading} id="notes" tabIndex={-1} className="text-2xl outline-none">
        Notes
      </h2>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p className="mt-2 text-lg text-stone-600">No notes yet.</p>
      ) : (
        <div aria-busy={loading}>
          <ul className="mt-3 border-t border-stone-300">
            {data.items.map((note) => (
              <li key={note.id} className="space-y-2 border-b border-stone-300 py-4">
                <p className="text-stone-600">
                  <span className="mr-3 font-semibold break-words text-charcoal">{note.authorName}</span>
                  {formatTime(note.createdAt)}
                </p>
                <p className="text-lg break-words whitespace-pre-line">{note.body}</p>
              </li>
            ))}
          </ul>
          <NotePager
            pagination={data.pagination}
            onTurn={(to) => {
              setPage(to);
              heading.current?.focus();
            }}
          />
        </div>
      )}
    </section>
  );
}
