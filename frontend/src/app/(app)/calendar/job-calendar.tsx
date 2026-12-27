'use client';

import dayjs from 'dayjs';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useSyncExternalStore, type MouseEvent } from 'react';
import { Calendar, dayjsLocalizer, type EventProps, type SlotInfo } from 'react-big-calendar';
import { Problem } from '@/components/gate';
import { filterClass } from '@/components/list';
import { statusColors } from '@/components/status-badge';
import { buttonClass } from '@/components/ui';
import {
  NOBODY,
  VIEWS,
  calendarHref,
  dateText,
  jobsBetween,
  loadAll,
  newJobHref,
  parseDate,
  rangeOf,
  rangeTitle,
  readCalendarFilters,
  turn,
  viewNames,
  visibleJobs,
  type CalendarFilters,
  type CalendarJob,
  type View,
} from '@/lib/calendar';
import { formatSchedule, statusNames, type Job } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import type { Person } from '@/lib/people';
import { useLoad } from '@/lib/use-load';
import './calendar.css';
import { DayList } from './day-list';

const localizer = dayjsLocalizer(dayjs);
const HOUR = 3_600_000;
const OPENING = new Date(1970, 0, 1, 7);
const nothing = () => {};

const WIDE = '(min-width: 48rem)';
function useWideScreen() {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(WIDE);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => matchMedia(WIDE).matches,
    () => true,
  );
}

function Details({ event }: { event: CalendarJob }) {
  return (
    <>
      <span className="font-semibold">{event.job.title}</span>
      <span className="block truncate">{event.job.customerName}</span>
      <span className={`block truncate ${event.workers ? '' : 'font-semibold'}`}>{event.workers || 'Not assigned'}</span>
    </>
  );
}

const stop = (event: MouseEvent) => event.stopPropagation();

/** A job on the calendar. Between the hours the package makes it a button; elsewhere it needs its own link. */
function JobEvent({ event, localizer: outsideHours }: EventProps<CalendarJob>) {
  if (!outsideHours) return <Details event={event} />;
  return (
    <Link href={`/jobs/${event.job.id}`} onClick={stop} className="block truncate text-sm">
      {event.job.title}
      {!event.workers && ' (not assigned)'}
    </Link>
  );
}

const components = { event: JobEvent };

const describe = ({ job, workers }: CalendarJob) =>
  [job.title, job.customerName, workers || 'Not assigned', statusNames[job.status], formatSchedule(job.scheduledStart, job.scheduledEnd)]
    .filter(Boolean)
    .join('\n');

const look = (event: CalendarJob) => ({
  className: `rounded-sm border-0 border-l-4 ${statusColors[event.job.status]} ${event.workers ? 'border-current/40' : 'border-brand'}`,
});

export function JobCalendar() {
  const router = useRouter();
  const wide = useWideScreen();
  const filters = readCalendarFilters(useSearchParams());
  // Seven columns do not fit on a phone.
  const chosen = filters.view ?? 'week';
  const view: View = chosen === 'week' && !wide ? 'day' : chosen;
  const date = useMemo(() => parseDate(filters.date)!, [filters.date]);
  const range = rangeOf(view, date);
  const { data, error, loading, reload } = useLoad<Job[]>(jobsBetween(range), loadAll);
  const employees = useLoad<Person[]>('/employees', loadAll).data;
  const contractors = useLoad<Person[]>('/contractors', loadAll).data;
  const events = useMemo(() => visibleJobs(data ?? [], filters.person), [data, filters.person]);

  const href = (change: Partial<CalendarFilters>) => calendarHref({ ...filters, ...change });
  const openDay = (day: Date) => router.push(href({ view: 'day', date: dateText(day) }));

  function onSlot({ start, end, action }: SlotInfo) {
    // Whole days are picked in the month and above the hours.
    if (end.getTime() - start.getTime() >= 23 * HOUR) openDay(start);
    else router.push(newJobHref(start, action === 'select' ? end : new Date(start.getTime() + HOUR)));
  }

  const step = 'flex h-12 items-center rounded-sm border-2 border-stone-400 px-4 font-semibold hover:border-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700';

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl">Calendar</h1>
        <Link href="/jobs/new" className={buttonClass()}>
          New job
        </Link>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          <Link href={href({ date: dateText(turn(view, date, -1)) })} aria-label={`Previous ${viewNames[view].toLowerCase()}`} className={step}>
            &lsaquo;
          </Link>
          <Link href={href({ date: '' })} className={step}>
            Today
          </Link>
          <Link href={href({ date: dateText(turn(view, date, 1)) })} aria-label={`Next ${viewNames[view].toLowerCase()}`} className={step}>
            &rsaquo;
          </Link>
        </div>
        <nav aria-label="Calendar view" className="flex overflow-hidden rounded-sm border-2 border-stone-400">
          {VIEWS.filter((each) => wide || each !== 'week').map((each) => (
            <Link
              key={each}
              href={href({ view: each })}
              aria-current={each === view ? 'true' : undefined}
              className={`flex h-11 items-center px-3 font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-orange-700 sm:px-4 ${
                each === view ? 'bg-charcoal text-white' : 'hover:bg-stone-100'
              }`}
            >
              {viewNames[each]}
            </Link>
          ))}
        </nav>
        <select
          aria-label="Who is on the job"
          // The names arrive after the page.
          key={employees && contractors ? 'ready' : 'waiting'}
          value={filters.person}
          onChange={(e) => router.push(href({ person: e.currentTarget.value }))}
          className={`${filterClass} w-full sm:w-auto sm:max-w-60`}
        >
          <option value="">Everyone</option>
          <option value={NOBODY}>Not assigned</option>
          {[
            ['Employees', employees] as const,
            ['Contractors', contractors] as const,
          ].map(
            ([label, people]) =>
              people &&
              people.length > 0 && (
                <optgroup key={label} label={label}>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </div>
      <h2 aria-live="polite" className="mt-6 text-2xl">
        {rangeTitle(view, date)}
      </h2>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : (
        <>
          <p role="status" className="mt-1 mb-4 text-stone-600">
            {loading ? 'Loading...' : `${events.length} ${events.length === 1 ? 'job' : 'jobs'}`}
            {!loading && (view === 'day' || view === 'week') && '. Choose an empty time to add one.'}
          </p>
          <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
            {view === 'list' ? (
              <DayList jobs={events} from={range.from} />
            ) : (
              <div className="job-calendar h-[75dvh] min-h-120">
                <Calendar<CalendarJob>
                  localizer={localizer}
                  events={events}
                  titleAccessor={(event) => event.job.title}
                  tooltipAccessor={describe}
                  view={view}
                  views={['day', 'week', 'month']}
                  date={date}
                  toolbar={false}
                  components={components}
                  eventPropGetter={look}
                  scrollToTime={OPENING}
                  selectable
                  onView={nothing}
                  onNavigate={nothing}
                  onDrillDown={openDay}
                  onSelectSlot={onSlot}
                  onSelectEvent={({ job }) => router.push(`/jobs/${job.id}`)}
                  onKeyPressEvent={({ job }, event) => {
                    const { key } = event as unknown as KeyboardEvent;
                    if (key !== 'Enter' && key !== ' ') return;
                    event.preventDefault();
                    router.push(`/jobs/${job.id}`);
                  }}
                  formats={{ dateFormat: 'D', dayFormat: 'ddd D' }}
                  messages={{ showMore: (n) => `${n} more` }}
                />
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
