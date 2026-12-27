import { api } from './api';
import { toLocalInput } from './job-form';
import { workersOf, type Job, type Page } from './jobs';

export const VIEWS = ['day', 'week', 'month', 'list'] as const;
export type View = (typeof VIEWS)[number];

export const viewNames: Record<View, string> = { day: 'Day', week: 'Week', month: 'Month', list: 'List' };

/** How many days the list shows. */
export const LIST_DAYS = 14;

/** The value of the person filter for jobs that nobody is assigned to. */
export const NOBODY = 'none';

const HOUR = 3_600_000;

export interface CalendarFilters {
  /** Null to let the size of the screen decide. */
  view: View | null;
  /** Like 2027-01-31, in the device's time zone. */
  date: string;
  /** An employee or contractor id, NOBODY, or empty for everyone. */
  person: string;
}

/** A date as the address writes it. */
export const dateText = (date: Date) => toLocalInput(date.toISOString()).slice(0, 10);

/** Midnight at the start of that day, or null if there is no such day. */
export function parseDate(text: string | null): Date | null {
  const match = /^([1-9]\d{3})-(\d\d)-(\d\d)$/.exec(text ?? '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dateText(date) === text ? date : null;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readCalendarFilters(params: { get(name: string): string | null }, today = new Date()): CalendarFilters {
  const view = params.get('view') as View | null;
  return {
    view: view && VIEWS.includes(view) ? view : null,
    date: dateText(parseDate(params.get('date')) ?? today),
    person: params.get('person') ?? '',
  };
}

export function calendarHref({ view, date, person }: Partial<CalendarFilters>): string {
  const params = new URLSearchParams();
  if (view) params.set('view', view);
  if (date) params.set('date', date);
  if (person) params.set('person', person);
  return params.size > 0 ? `/calendar?${params}` : '/calendar';
}

// Counting in days, not hours, keeps this right when the clocks change.
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const startOfWeek = (d: Date) => addDays(d, -d.getDay());

/** The first moment a view shows and the first one after it. Weeks start on Sunday. */
export function rangeOf(view: View, date: Date): { from: Date; to: Date } {
  if (view === 'day') return { from: addDays(date, 0), to: addDays(date, 1) };
  if (view === 'list') return { from: addDays(date, 0), to: addDays(date, LIST_DAYS) };
  if (view === 'week') return { from: startOfWeek(date), to: addDays(startOfWeek(date), 7) };
  // A month is shown as whole weeks.
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { from: startOfWeek(new Date(date.getFullYear(), date.getMonth(), 1)), to: addDays(startOfWeek(last), 7) };
}

/** The day to show after going one page forward (1) or back (-1). */
export function turn(view: View, date: Date, by: 1 | -1): Date {
  if (view === 'month') return new Date(date.getFullYear(), date.getMonth() + by, 1);
  return addDays(date, by * { day: 1, week: 7, list: LIST_DAYS }[view]);
}

const longDay = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });

/** What the calendar is showing, in words. */
export function rangeTitle(view: View, date: Date): string {
  if (view === 'day') return longDay.format(date);
  if (view === 'month') return month.format(date);
  const { from, to } = rangeOf(view, date);
  return shortDay.formatRange(from, addDays(to, -1));
}

/** The API's address for the jobs in a range. */
export const jobsBetween = ({ from, to }: { from: Date; to: Date }) =>
  `/jobs?${new URLSearchParams({ scheduledFrom: from.toISOString(), scheduledTo: to.toISOString() })}`;

/** Loads every page of a list, for things that need all of it at once. */
export async function loadAll<T extends { id: string }>(path: string): Promise<T[]> {
  const found = new Map<string, T>();
  const joined = `${path}${path.includes('?') ? '&' : '?'}pageSize=100`;
  for (let page = 1, last = 1; page <= last; page++) {
    const { items, pagination } = await api.request<Page<T>>('GET', `${joined}&page=${page}`);
    // Someone may add a job between two pages, which can repeat one.
    for (const item of items) found.set(item.id, item);
    last = pagination.totalPages;
  }
  return [...found.values()];
}

export interface CalendarJob {
  job: Job;
  start: Date;
  end: Date;
  /** Everyone on the job, or an empty string. */
  workers: string;
}

/** When a job starts and ends, in milliseconds. Without an end, or without a start, it takes an hour. */
export function spanOf({ scheduledStart, scheduledEnd }: Pick<Job, 'scheduledStart' | 'scheduledEnd'>) {
  const start = scheduledStart ? Date.parse(scheduledStart) : scheduledEnd ? Date.parse(scheduledEnd) - HOUR : null;
  if (start === null) return null;
  return { start, end: scheduledEnd ? Date.parse(scheduledEnd) : start + HOUR };
}

/** Where a job sits on the calendar. */
export function toCalendarJob(job: Job): CalendarJob | null {
  const span = spanOf(job);
  if (!span) return null;
  return {
    job,
    start: new Date(span.start),
    // Anything shorter would be too thin to read.
    end: new Date(Math.max(span.end, span.start + HOUR / 2)),
    workers: workersOf(job),
  };
}

/** The jobs to show. Cancelled ones would only hide the real work. */
export function visibleJobs(jobs: Job[], person: string): CalendarJob[] {
  return jobs
    .filter((job) => job.status !== 'cancelled')
    .filter((job) =>
      person === NOBODY
        ? !job.assignedEmployeeId && !job.contractorId
        : !person || job.assignedEmployeeId === person || job.contractorId === person,
    )
    .map(toCalendarJob)
    .filter((each) => each !== null);
}

/** Jobs by the day they start, in order. One already under way counts on the first day shown. */
export function byDay(jobs: CalendarJob[], from: Date): { day: string; jobs: CalendarJob[] }[] {
  const days = new Map<string, CalendarJob[]>();
  for (const each of [...jobs].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const day = dateText(each.start < from ? from : each.start);
    days.set(day, [...(days.get(day) ?? []), each]);
  }
  return [...days].map(([day, list]) => ({ day, jobs: list }));
}

/** A time picked on the calendar, as the job form's inputs write it. */
export interface Slot {
  scheduledStart: string;
  scheduledEnd: string;
}

export const newJobHref = (start: Date, end: Date) =>
  `/jobs/new?${new URLSearchParams({ start: toLocalInput(start.toISOString()), end: toLocalInput(end.toISOString()) })}`;

export function readSlot(params: { get(name: string): string | null }): Slot | null {
  const read = (name: string) => {
    const text = params.get(name) ?? '';
    return /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : null;
  };
  const scheduledStart = read('start');
  const scheduledEnd = read('end');
  return scheduledStart && scheduledEnd && scheduledEnd >= scheduledStart ? { scheduledStart, scheduledEnd } : null;
}
