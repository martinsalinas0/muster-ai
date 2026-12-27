import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { NOBODY } from '../src/lib/calendar';
import { awayText, datesText, daysBetween, daysOf, findAway, readDaysOffForm, visibleAway, type DaysOff } from '../src/lib/days-off';

afterEach(() => vi.restoreAllMocks());

const off: DaysOff = { id: 'o', employeeId: 'e', contractorId: null, personName: 'Aisha', startsOn: '2027-03-10', endsOn: '2027-03-12' };
const iso = (...parts: [number, number, number, number?]) => new Date(...parts).toISOString();
const booking = { people: [{ kind: 'employee' as const, id: 'e' }] };

describe('the words', () => {
  it('names one day or a range', () => {
    expect(datesText({ startsOn: '2027-03-10', endsOn: '2027-03-10' })).toBe('Mar 10, 2027');
    expect(awayText(off)).toBe('Aisha is away Mar 10, 2027 to Mar 12, 2027');
  });
});

describe('the days of a job', () => {
  it('counts each day it touches, but not one it only ends at', () => {
    expect(daysOf({ scheduledStart: iso(2027, 2, 9, 9), scheduledEnd: iso(2027, 2, 10, 12) })).toEqual({ from: '2027-03-09', to: '2027-03-10' });
    expect(daysOf({ scheduledStart: iso(2027, 2, 9, 20), scheduledEnd: iso(2027, 2, 10) })).toEqual({ from: '2027-03-09', to: '2027-03-09' });
    expect(daysOf({ scheduledStart: iso(2027, 2, 9), scheduledEnd: iso(2027, 2, 9) })).toEqual({ from: '2027-03-09', to: '2027-03-09' });
    expect(daysOf({ scheduledStart: null, scheduledEnd: null })).toBeNull();
    expect(daysBetween(new Date(2027, 2, 7), new Date(2027, 2, 14))).toEqual({ from: '2027-03-07', to: '2027-03-13' });
  });

  it('asks about the people on the job only', async () => {
    const page = { items: [off], pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 } };
    const request = vi.spyOn(api, 'request').mockResolvedValue(page);
    expect(await findAway({ ...booking, scheduledStart: iso(2027, 2, 10, 9), scheduledEnd: null })).toEqual([awayText(off)]);
    expect(request.mock.calls.map((call) => call[1])).toEqual(['/days-off?from=2027-03-10&to=2027-03-10&employeeId=e&pageSize=100&page=1']);
    expect(await findAway({ ...booking, scheduledStart: null, scheduledEnd: null })).toEqual([]);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('on the calendar', () => {
  it('takes whole days, for the chosen person', () => {
    expect(visibleAway([off], '')).toEqual([{ away: off, start: new Date(2027, 2, 10), end: new Date(2027, 2, 13), allDay: true }]);
    expect(visibleAway([off], 'e')).toHaveLength(1);
    expect(visibleAway([off], 'x')).toEqual([]);
    expect(visibleAway([off], NOBODY)).toEqual([]);
  });
});

describe('the form', () => {
  it('reads one day or several, and refuses what makes no sense', () => {
    expect(readDaysOffForm({ startsOn: '2027-03-10', endsOn: '' })).toEqual({ dates: { startsOn: '2027-03-10', endsOn: '2027-03-10' } });
    expect(readDaysOffForm({ startsOn: '2027-03-10', endsOn: '2027-03-12' })).toEqual({ dates: { startsOn: '2027-03-10', endsOn: '2027-03-12' } });
    expect(readDaysOffForm({ startsOn: '' })).toHaveProperty('errors.startsOn');
    expect(readDaysOffForm({ startsOn: '2027-03-10', endsOn: '2027-03-09' })).toHaveProperty('errors.endsOn');
    expect(readDaysOffForm({ startsOn: '2027-03-10', endsOn: '2028-03-10' })).toHaveProperty('errors.endsOn');
  });
});
