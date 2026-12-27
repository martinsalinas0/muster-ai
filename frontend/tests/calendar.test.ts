import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import {
  NOBODY,
  byDay,
  calendarHref,
  dateText,
  loadAll,
  newJobHref,
  parseDate,
  rangeOf,
  rangeTitle,
  readCalendarFilters,
  readSlot,
  toCalendarJob,
  turn,
  visibleJobs,
  type View,
} from '../src/lib/calendar';
import type { Job } from '../src/lib/jobs';

const day = (text: string) => parseDate(text)!;
const params = (address: string) => new URL(address, 'https://muster.test').searchParams;
const job = (changes: Partial<Job>) => ({ id: 'j', status: 'scheduled', scheduledStart: null, scheduledEnd: null, crew: [], ...changes }) as Job;

afterEach(() => vi.restoreAllMocks());

describe('the address', () => {
  it('keeps the filters', () => {
    const filters = { view: 'month', date: '2027-02-03', person: 'p' } as const;
    expect(readCalendarFilters(params(calendarHref(filters)))).toEqual(filters);
  });

  it.each(['2027-02-30', '2027-13-01', 'soon', '', '2027-2-3'])('shows today for the date "%s"', (date) => {
    const read = readCalendarFilters(params(`/calendar?view=year&date=${date}`), day('2026-12-26'));
    expect(read).toEqual({ view: null, date: '2026-12-26', person: '' });
  });
});

describe('what a view covers', () => {
  it.each<[View, string, string, string]>([
    ['day', '2026-12-31', '2026-12-31', '2027-01-01'],
    ['week', '2026-12-31', '2026-12-27', '2027-01-03'],
    ['week', '2026-12-27', '2026-12-27', '2027-01-03'],
    ['month', '2026-12-15', '2026-11-29', '2027-01-03'],
    ['month', '2026-02-10', '2026-02-01', '2026-03-01'],
    ['list', '2026-12-26', '2026-12-26', '2027-01-09'],
    // The clocks change in this week in the United States.
    ['week', '2027-03-15', '2027-03-14', '2027-03-21'],
  ])('%s of %s', (view, date, from, to) => {
    const range = rangeOf(view, day(date));
    expect([dateText(range.from), dateText(range.to)]).toEqual([from, to]);
    expect([range.from.getHours(), range.to.getHours()]).toEqual([0, 0]);
  });

  it('turns pages without skipping a month', () => {
    expect(dateText(turn('month', day('2027-01-31'), 1))).toBe('2027-02-01');
    expect(dateText(turn('week', day('2026-12-30'), 1))).toBe('2027-01-06');
    expect(dateText(turn('day', day('2027-01-01'), -1))).toBe('2026-12-31');
  });

  it('is named in words', () => {
    expect(rangeTitle('month', day('2026-12-26'))).toBe('December 2026');
    expect(rangeTitle('week', day('2026-12-26')).replace(/\s/g, ' ')).toMatch(/^Dec 20 . 26, 2026$/);
  });
});

describe('jobs', () => {
  const at = (hour: number, minute = 0) => new Date(Date.UTC(2027, 0, 5, hour, minute));
  it.each([
    ['both times', at(9), at(12), at(9), at(12)],
    ['no end', at(9), null, at(9), at(10)],
    ['no start', null, at(12), at(11), at(12)],
    ['no length', at(9), at(9), at(9), at(9, 30)],
  ])('are placed with %s', (_, start, end, from, to) => {
    const placed = toCalendarJob(
      job({ scheduledStart: start?.toISOString() ?? null, scheduledEnd: end?.toISOString() ?? null }),
    );
    expect(placed).toMatchObject({ start: from, end: to });
  });

  it('are left out without a time', () => expect(toCalendarJob(job({}))).toBeNull());

  it('are filtered by person, and never cancelled', () => {
    const base = { scheduledStart: at(9).toISOString() };
    const jobs = [
      job({ ...base, id: 'amy', assignedEmployeeId: 'e' }),
      job({ ...base, id: 'both', assignedEmployeeId: 'e', contractorId: 'c' }),
      job({ ...base, id: 'crew', crew: [{ kind: 'contractor', id: 'c', name: 'Cy' }] }),
      job({ ...base, id: 'nobody' }),
      job({ ...base, id: 'off', status: 'cancelled' }),
    ];
    const ids = (person: string) => visibleJobs(jobs, person).map((each) => each.job.id);
    expect(ids('')).toEqual(['amy', 'both', 'crew', 'nobody']);
    expect(ids('e')).toEqual(['amy', 'both']);
    expect(ids('c')).toEqual(['both', 'crew']);
    expect(ids(NOBODY)).toEqual(['nobody']);
  });

  it('are listed by day', () => {
    const placed = ['2026-12-28T15:00', '2026-12-20T09:00', '2026-12-28T08:00'].map(
      (start) => toCalendarJob(job({ id: start, scheduledStart: new Date(start).toISOString() }))!,
    );
    expect(byDay(placed, day('2026-12-26')).map((each) => [each.day, each.jobs.map((j) => j.job.id)])).toEqual([
      ['2026-12-26', ['2026-12-20T09:00']],
      ['2026-12-28', ['2026-12-28T08:00', '2026-12-28T15:00']],
    ]);
  });

  it('are loaded from every page, once each', async () => {
    const pages = [[{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]];
    const request = vi.spyOn(api, 'request').mockImplementation(async (_method, path) => ({
      items: pages[Number(params(path).get('page')) - 1],
      pagination: { page: 1, pageSize: 100, total: 4, totalPages: 2 },
    }));
    expect(await loadAll('/jobs?x=1')).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    expect(request.mock.calls.map(([, path]) => path)).toEqual(['/jobs?x=1&pageSize=100&page=1', '/jobs?x=1&pageSize=100&page=2']);
  });
});

describe('a time picked for a new job', () => {
  it('reaches the form', () => {
    const start = new Date(2027, 0, 5, 9);
    expect(readSlot(params(newJobHref(start, new Date(2027, 0, 5, 10, 30))))).toEqual({
      scheduledStart: '2027-01-05T09:00',
      scheduledEnd: '2027-01-05T10:30',
    });
  });

  it.each(['', '?start=2027-01-05T09:00', '?start=x&end=y', '?start=2027-01-05T09:00&end=2027-01-05T08:00'])(
    'is ignored when it makes no sense: %s',
    (query) => expect(readSlot(params(`/jobs/new${query}`))).toBeNull(),
  );
});
