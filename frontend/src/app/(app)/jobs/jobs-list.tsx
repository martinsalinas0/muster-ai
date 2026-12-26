'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { StatusBadge } from '@/components/status-badge';
import { buttonClass, linkClass } from '@/components/ui';
import { JOB_STATUSES, formatSchedule, jobQuery, readJobFilters, statusNames, type Job, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

const control = 'h-12 rounded-sm border-2 border-stone-400 bg-white px-3 text-base outline-none focus:border-charcoal';
const columns = 'md:grid md:grid-cols-[minmax(0,5fr)_7rem_minmax(0,4fr)_minmax(0,3fr)] md:items-center md:gap-x-5';

export function JobsList() {
  const router = useRouter();
  const filters = readJobFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<Job>>(`/jobs${jobQuery(filters)}`);

  function onFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '');
    router.push(`/jobs${jobQuery(readJobFilters({ get: read }))}`);
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl">Jobs</h1>
        <Link href="/jobs/new" className={buttonClass()}>
          New job
        </Link>
      </div>
      <form
        // Starts over when the address changes, for example on Back.
        key={`${filters.status} ${filters.search}`}
        role="search"
        onSubmit={onFilter}
        className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]"
      >
        <input
          type="search"
          name="search"
          aria-label="Search by title or address"
          placeholder="Title or address"
          maxLength={200}
          defaultValue={filters.search}
          className={`min-w-0 placeholder:text-stone-500 ${control}`}
        />
        <select
          name="status"
          aria-label="Status"
          defaultValue={filters.status}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className={control}
        >
          <option value="">All statuses</option>
          {JOB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusNames[s]}
            </option>
          ))}
        </select>
        <button className="h-12 cursor-pointer rounded-sm bg-charcoal px-6 font-semibold text-white hover:bg-stone-700 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700">
          Search
        </button>
      </form>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <Results data={data} filters={filters} />
        </div>
      )}
    </>
  );
}

function Results({ data, filters }: { data: Page<Job>; filters: ReturnType<typeof readJobFilters> }) {
  const { page, total, totalPages } = data.pagination;
  const filtered = filters.search !== '' || filters.status !== '';

  if (total === 0) {
    return (
      <div role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
        {filtered ? (
          <>
            <p>No jobs match.</p>
            <p className="mt-2">
              <Link href="/jobs" className={linkClass}>
                Show all jobs
              </Link>
            </p>
          </>
        ) : (
          <p>
            No jobs yet.{' '}
            <Link href="/jobs/new" className={linkClass}>
              Create the first one
            </Link>
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <p role="status" className="mt-6 text-stone-600">
        {total} {total === 1 ? 'job' : 'jobs'}
        {totalPages > 1 && `, page ${page} of ${totalPages}`}
      </p>
      <div aria-hidden className={`mt-4 hidden border-b-2 border-charcoal px-3 pb-2 font-semibold ${columns}`}>
        <span>Job</span>
        <span>Status</span>
        <span>Scheduled</span>
        <span>Assigned to</span>
      </div>
      <ul className="mt-3 border-t-2 border-stone-200 md:mt-0 md:border-t-0">
        {data.items.map((job) => (
          <li key={job.id} className="border-b border-stone-300">
            <Link
              href={`/jobs/${job.id}`}
              className={`block space-y-1.5 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:space-y-0 md:px-3 ${columns}`}
            >
              <span className="block min-w-0 break-words">
                <span className="block text-lg leading-snug font-semibold">{job.title}</span>
                <span className="block text-stone-600">{job.customerName}</span>
              </span>
              <span className="block">
                <StatusBadge status={job.status} />
              </span>
              <span className="block">
                {formatSchedule(job.scheduledStart, null) ?? <span className="text-stone-600">Not scheduled</span>}
              </span>
              <span className="block min-w-0 break-words">
                {[job.assignedEmployeeName, job.contractorName].filter(Boolean).join(', ') || (
                  <span className="text-stone-600">Not assigned</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {data.items.length === 0 && (
        <p className="py-5 text-lg">
          There is nothing on this page.{' '}
          <Link href={`/jobs${jobQuery({ ...filters, page: 1 })}`} className={linkClass}>
            Go to the first page
          </Link>
        </p>
      )}
      {totalPages > 1 && data.items.length > 0 && (
        <nav aria-label="Pages" className="mt-6 flex justify-between text-lg">
          <span>
            {page > 1 && (
              <Link href={`/jobs${jobQuery({ ...filters, page: page - 1 })}`} className={linkClass}>
                Previous page
              </Link>
            )}
          </span>
          <span>
            {page < totalPages && (
              <Link href={`/jobs${jobQuery({ ...filters, page: page + 1 })}`} className={linkClass}>
                Next page
              </Link>
            )}
          </span>
        </nav>
      )}
    </>
  );
}
