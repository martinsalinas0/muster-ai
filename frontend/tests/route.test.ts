import { describe, expect, it } from 'vitest';
import { tripHrefs } from '../src/lib/directions';
import type { SharedJob } from '../src/lib/jobs';
import type { Person } from '../src/lib/people';
import { addressesLeft, moved, otherDay, ownPerson, readRouteFilters, routeHref, routeQuery } from '../src/lib/route';

const id = '00000000-0000-4000-8000-000000000001';
const today = new Date(2026, 11, 27);
const read = (query: string) => readRouteFilters(new URLSearchParams(query), today);

it('keeps the day and the person in the address', () => {
  expect(read('')).toEqual({ date: '2026-12-27', person: '' });
  expect(read(`date=2027-01-02&person=employee:${id}`)).toEqual({ date: '2027-01-02', person: `employee:${id}` });
  expect(read('date=2027-02-30&person=customer:1')).toEqual({ date: '2026-12-27', person: '' });
  expect(routeHref({ date: '2026-12-27', person: '' }, today)).toBe('/route');
  const filters = { date: '2027-01-02', person: `contractor:${id}` };
  expect(readRouteFilters(new URL(routeHref(filters, today), 'https://muster.test').searchParams, today)).toEqual(filters);
  expect([otherDay('2026-12-31', 1), otherDay('2027-03-01', -1)]).toEqual(['2027-01-01', '2027-02-28']);
});

it('asks for the right person', () => {
  expect(routeQuery({ date: '2027-01-02', person: `contractor:${id}` }, 'America/Chicago')).toEqual({ day: '2027-01-02', timeZone: 'America/Chicago', contractorId: id });
  expect(routeQuery({ date: '2027-01-02', person: '' }, 'UTC')).toEqual({ day: '2027-01-02', timeZone: 'UTC' });
  const people = [{ id: 'a', userId: 'x' }, { id: 'b', userId: 'me' }] as Person[];
  expect([ownPerson(people, 'me'), ownPerson(people, 'nobody')]).toEqual(['employee:b', '']);
});

it('moves one stop at a time', () => {
  expect(moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
  expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
  expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  expect(moved(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
});

it('drives only to what is left', () => {
  const stop = (status: string, serviceAddress: string | null) => ({ status, serviceAddress }) as SharedJob;
  expect(addressesLeft([stop('completed', '1 A St'), stop('scheduled', '2 B St'), stop('new', null), stop('in_progress', ' ')])).toEqual(['2 B St']);
});

describe('the whole trip', () => {
  const stops = (n: number) => Array.from({ length: n }, (_, i) => `${i + 1} Main St\nAustin, TX`);
  const parts = (n: number, device: string) => tripHrefs(stops(n), device).map((part) => ({ ...part, params: new URL(part.href).searchParams }));

  it('is one link in the order of the stops', () => {
    const [part, ...rest] = parts(3, 'Macintosh');
    expect(rest).toEqual([]);
    expect(part!.params.get('waypoints')).toBe('1 Main St Austin, TX|2 Main St Austin, TX');
    expect(part!.params.get('destination')).toBe('3 Main St Austin, TX');
    expect(part!.params.has('origin')).toBe(false);
    expect(parts(1, 'iPhone')[0]!.params.has('waypoints')).toBe(false);
    expect(tripHrefs([], 'iPhone')).toEqual([]);
  });

  it('is split where Google stops, and each part starts where the last one ended', () => {
    const phone = parts(9, 'iPhone');
    expect(phone.map((part) => part.stops)).toEqual([4, 4, 1]);
    expect(phone[1]!.params.get('origin')).toBe('4 Main St Austin, TX');
    expect(phone[2]!.params.get('origin')).toBe('8 Main St Austin, TX');
    expect(parts(11, 'Windows').map((part) => part.stops)).toEqual([10, 1]);
  });

  it('never makes a link that is too long', () => {
    const long = tripHrefs(Array.from({ length: 10 }, () => 'x y '.repeat(120)), 'Windows');
    expect(long.reduce((sum, part) => sum + part.stops, 0)).toBe(10);
    expect(long.every(({ href }) => href.length <= 2048)).toBe(true);
  });
});
