'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Address } from '@/components/address';
import { Problem, Redirect, UserOnly, Waiting, isStaff } from '@/components/gate';
import { filterClass } from '@/components/list';
import { StatusBadge } from '@/components/status-badge';
import { Button, FormError, buttonClass, linkClass } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { dateText, loadAll, parseDate, rangeTitle } from '@/lib/calendar';
import { tripHrefs } from '@/lib/directions';
import { formatSchedule, isOver, type SharedJob } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import type { Person } from '@/lib/people';
import { placeName } from '@/lib/places';
import {
  addressesLeft,
  moved,
  otherDay,
  ownPerson,
  readRouteFilters,
  routeHref,
  routeQuery,
  type DayRoute,
  type RouteFilters,
} from '@/lib/route';
import { useLoad } from '@/lib/use-load';

export function RoutePage() {
  return (
    <UserOnly>
      {({ user }) => (isStaff(user) ? <StaffRoute user={user} /> : user.role === 'contractor' ? <OwnRoute /> : <Redirect to="/" />)}
    </UserOnly>
  );
}

const useFilters = () => readRouteFilters(useSearchParams());

function OwnRoute() {
  const filters = { ...useFilters(), person: '' };
  return (
    <>
      <h1 className="text-4xl">Your route</h1>
      <DayPicker filters={filters} />
      <Day filters={filters} />
    </>
  );
}

function StaffRoute({ user }: { user: User }) {
  const router = useRouter();
  const chosen = useFilters();
  const employees = useLoad<Person[]>('/employees?isActive=true', loadAll);
  const contractors = useLoad<Person[]>('/contractors?isActive=true', loadAll);
  const error = employees.error ?? contractors.error;
  if (error) {
    const retry = () => {
      employees.reload();
      contractors.reload();
    };
    return <Problem message={messageFor(error)} retry={retry} />;
  }
  if (!employees.data || !contractors.data) return <Waiting />;
  const filters = { ...chosen, person: chosen.person || ownPerson(employees.data, user.id) };
  const groups = [
    ['Employees', 'employee', employees.data],
    ['Contractors', 'contractor', contractors.data],
  ] as const;
  const isListed = groups.some(([, kind, people]) => people.some(({ id }) => `${kind}:${id}` === filters.person));

  return (
    <>
      <h1 className="text-4xl">Route</h1>
      <DayPicker filters={filters}>
        <select
          aria-label="Whose route"
          value={filters.person}
          onChange={(e) => router.push(routeHref({ ...filters, person: e.currentTarget.value }))}
          className={`${filterClass} w-full sm:w-auto sm:max-w-60`}
        >
          {!filters.person && <option value="">Choose a person</option>}
          {filters.person && !isListed && <option value={filters.person}>No longer active</option>}
          {groups.map(
            ([label, kind, people]) =>
              people.length > 0 && (
                <optgroup key={kind} label={label}>
                  {people.map(({ id, name }) => (
                    <option key={id} value={`${kind}:${id}`}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </DayPicker>
      {filters.person ? (
        <Day filters={filters} />
      ) : (
        <p className="mt-6 border-l-4 border-stone-300 px-4 py-2 text-lg">Choose whose route to see.</p>
      )}
    </>
  );
}

const step =
  'flex h-12 items-center rounded-sm border-2 border-stone-400 px-4 font-semibold hover:border-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700';

function DayPicker({ filters, children }: { filters: RouteFilters; children?: React.ReactNode }) {
  const on = (date: string) => routeHref({ ...filters, date });
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          <Link href={on(otherDay(filters.date, -1))} aria-label="Previous day" className={step}>
            &lsaquo;
          </Link>
          <Link href={on(dateText(new Date()))} className={step}>
            Today
          </Link>
          <Link href={on(otherDay(filters.date, 1))} aria-label="Next day" className={step}>
            &rsaquo;
          </Link>
        </div>
        {children}
      </div>
      <h2 aria-live="polite" className="mt-6 text-2xl">
        {rangeTitle('day', parseDate(filters.date)!)}
      </h2>
    </>
  );
}

function Day({ filters }: { filters: RouteFilters }) {
  const query = routeQuery(filters);
  const path = `/routes?${new URLSearchParams(query)}`;
  const { data, error, loading, reload } = useLoad<DayRoute>(path);
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  // Another person's stops must not show under a new name.
  if (!data || loading) return <Waiting />;
  return <Stops key={path} loaded={data} query={query} reload={reload} />;
}

function Stops({ loaded, query, reload }: { loaded: DayRoute; query: object; reload: () => void }) {
  const [route, setRoute] = useState(loaded);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { stops } = route;
  const trip = tripHrefs(addressesLeft(stops));

  /** Shows the new order at once, and the old one again if it was not saved. */
  async function save(next: SharedJob[], jobIds: string[], done: string) {
    const before = route;
    setSaving(true);
    setMessage('');
    setError(null);
    setRoute({ ...route, stops: next });
    try {
      setRoute(await api.request<DayRoute>('PUT', '/routes', { ...query, jobIds }));
      setMessage(done);
    } catch (err) {
      setRoute(before);
      setError(`The order was not saved. ${messageFor(err)}`);
    } finally {
      setSaving(false);
    }
  }

  function move(index: number, by: 1 | -1) {
    const next = moved(stops, index, by);
    save(next, next.map(({ id }) => id), `${stops[index]!.title} is now stop ${index + by + 1}`);
  }

  if (stops.length === 0) return <p className="mt-4 border-l-4 border-stone-300 px-4 py-2 text-lg">No jobs on this day.</p>;
  return (
    <div className="max-w-3xl">
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {trip.map(({ href, stops: count }, i) => (
          <a key={href} href={href} target="_blank" rel="noreferrer" className={buttonClass(i === 0 ? undefined : 'secondary')}>
            {trip.length === 1 ? 'Open the trip in Google Maps' : `Open part ${i + 1} (${count} ${count === 1 ? 'stop' : 'stops'})`}
          </a>
        ))}
        {route.isReordered && (
          <Button type="button" kind="secondary" inline disabled={saving} onClick={() => save(stops, [], 'Back in order of time')}>
            Put back in order of time
          </Button>
        )}
      </div>
      {trip.length > 1 && (
        <p className="mt-2 text-stone-600">Google Maps takes only a few stops at once, so the trip is in {trip.length} parts.</p>
      )}
      <p role="status" className="mt-2 min-h-6 text-stone-600">
        {message}
      </p>
      <FormError>{error}</FormError>
      {error && (
        <button type="button" onClick={reload} className={`cursor-pointer ${linkClass}`}>
          Load the route again
        </button>
      )}
      <ol className="mt-2 border-t-2 border-charcoal">
        {stops.map((job, i) => (
          <li key={job.id} className="flex items-start gap-3 border-b border-stone-300 py-4 sm:gap-4">
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-full font-display text-xl font-bold ${
                isOver(job.status) ? 'bg-stone-200 text-stone-700' : 'bg-charcoal text-white'
              }`}
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <Link href={`/jobs/${job.id}`} className={`text-lg leading-snug break-words ${linkClass}`}>
                {job.title}
              </Link>
              <p className="break-words">{job.customerName}</p>
              <p className="text-stone-600">{formatSchedule(job.scheduledStart, job.scheduledEnd)}</p>
              <div className="mt-1">
                {placeName(job.place?.label) && <span className="block">{job.place!.label}</span>}
                {job.serviceAddress ? (
                  <Address address={job.serviceAddress} />
                ) : (
                  <strong className="text-red-700">No address, so not in the trip</strong>
                )}
              </div>
              <div className="mt-2">
                <StatusBadge status={job.status} />
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <MoveButton label={`Move ${job.title} up`} disabled={saving || i === 0} onClick={() => move(i, -1)}>
                Up
              </MoveButton>
              <MoveButton label={`Move ${job.title} down`} disabled={saving || i === stops.length - 1} onClick={() => move(i, 1)}>
                Down
              </MoveButton>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function MoveButton({ label, children, ...props }: { label: string; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className="h-11 cursor-pointer rounded-sm border-2 border-stone-400 px-3 font-semibold hover:border-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700 disabled:cursor-default disabled:opacity-40"
    >
      {children}
    </button>
  );
}
