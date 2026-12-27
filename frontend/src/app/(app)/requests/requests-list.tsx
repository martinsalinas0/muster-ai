'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Problem, UserOnly, Waiting, isManager } from '@/components/gate';
import { Pager, filterClass } from '@/components/list';
import { RequestBadge } from '@/components/request-badge';
import { buttonClass, linkClass } from '@/components/ui';
import { formatTime, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import {
  REQUEST_STATUSES,
  readRequestFilters,
  requestStatusNames,
  requestsHref,
  requestsPath,
  type OwnRequest,
  type RequestStatus,
  type WorkRequest,
} from '@/lib/work-requests';
import { LinkSettings } from './link-settings';

export function RequestsList() {
  return (
    <UserOnly>
      {({ user, company }) =>
        isManager(user) ? <CompanyList isOwner={user.role === 'owner'} /> : <OwnList companyName={company.name} />
      }
    </UserOnly>
  );
}

function CompanyList({ isOwner }: { isOwner: boolean }) {
  const router = useRouter();
  const filters = readRequestFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<WorkRequest>>(requestsPath(filters));
  return (
    <>
      <h1 className="text-4xl">Requests</h1>
      <LinkSettings isOwner={isOwner} />
      <select
        aria-label="Status"
        value={filters.status}
        onChange={(e) => router.push(requestsHref({ status: e.target.value as RequestStatus | '' }))}
        className={`mt-6 w-full sm:w-60 ${filterClass}`}
      >
        <option value="">All statuses</option>
        {REQUEST_STATUSES.map((s) => (
          <option key={s} value={s}>
            {requestStatusNames[s]}
          </option>
        ))}
      </select>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
          {filters.status ? (
            <>
              No requests match.{' '}
              <Link href="/requests" className={linkClass}>
                Show all requests
              </Link>
            </>
          ) : (
            'No requests yet. They appear here when someone uses your link, or a customer asks from their login.'
          )}
        </p>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <ul className="mt-6 border-t-2 border-charcoal">
            {data.items.map((request) => (
              <li key={request.id} className="border-b border-stone-300">
                <Link
                  href={`/requests/${request.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:px-3"
                >
                  <span className="text-lg font-semibold break-words">{request.name}</span>
                  <span>
                    <RequestBadge status={request.status} />
                  </span>
                  <span className="col-span-2 line-clamp-2 break-words">{request.description}</span>
                  <span className="col-span-2 text-stone-600">{formatTime(request.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager data={data} href={(page) => requestsHref({ ...filters, page })} />
        </div>
      )}
    </>
  );
}

/** A customer's own requests, shown whole because there is nothing more to open. */
function OwnList({ companyName }: { companyName: string }) {
  const { page } = readRequestFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<OwnRequest>>(requestsPath({ status: '', page }));
  return (
    <>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="min-w-0 text-4xl break-words">Your requests to {companyName}</h1>
        <Link href="/requests/new" className={`shrink-0 ${buttonClass()}`}>
          Request work
        </Link>
      </div>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
          No requests yet.
        </p>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <ul className="mt-6 border-t-2 border-charcoal">
            {data.items.map(({ id, description, preferredTime, placeLabel, status, createdAt }) => (
              <li key={id} className="space-y-1 border-b border-stone-300 px-1 py-4 md:px-3">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-600">{formatTime(createdAt)}</span>
                  <RequestBadge status={status} own />
                </div>
                <p className="text-lg break-words whitespace-pre-line">{description}</p>
                {placeLabel && <p className="break-words text-stone-600">At: {placeLabel}</p>}
                {preferredTime && <p className="break-words text-stone-600">Preferred time: {preferredTime}</p>}
              </li>
            ))}
          </ul>
          <Pager data={data} href={(to) => requestsHref({ page: to })} />
        </div>
      )}
    </>
  );
}
