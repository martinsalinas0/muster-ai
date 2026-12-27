import { describe, expect, it } from 'vitest';
import { clashesAmong, type Booking } from '../src/lib/clashes';
import type { Job } from '../src/lib/jobs';
import { canBeOnTheWay, visitEmailLabel, type Visit } from '../src/lib/visits';

const at = (hour: number) => `2030-01-10T${String(hour).padStart(2, '0')}:00:00.000Z`;

describe('booked twice', () => {
  const mine: Booking = { id: 'mine', scheduledStart: at(10), scheduledEnd: at(12), people: [{ kind: 'employee', id: 'amy' }, { kind: 'contractor', id: 'bob' }] };
  const job = (more: Partial<Job>) =>
    ({ id: 'other', status: 'scheduled', scheduledStart: at(11), scheduledEnd: at(13), assignedEmployeeId: 'amy', assignedEmployeeName: 'Amy', contractorId: null, contractorName: null, crew: [], ...more }) as Job;
  const who = (more: Partial<Job>, booking = mine) => clashesAmong(booking, [job(more)]).map((c) => c.who);

  it('finds the same person at an overlapping time', () => {
    expect(who({})).toEqual(['Amy']);
    expect(who({ scheduledStart: at(9), scheduledEnd: at(14) })).toEqual(['Amy']);
    expect(who({ contractorId: 'bob', contractorName: 'Bob' })).toEqual(['Amy and Bob']);
    expect(who({ assignedEmployeeId: 'cat', crew: [{ kind: 'employee', id: 'amy', name: 'Amy' }] })).toEqual(['Amy']);
  });

  it('leaves out other people, times that only touch, finished jobs, and the job itself', () => {
    expect(who({ assignedEmployeeId: 'cat' })).toEqual([]);
    expect(who({ scheduledStart: at(12), scheduledEnd: at(13) })).toEqual([]);
    expect(who({ scheduledStart: at(8), scheduledEnd: at(10) })).toEqual([]);
    for (const status of ['completed', 'cancelled'] as const) expect(who({ status })).toEqual([]);
    expect(who({ id: 'mine' })).toEqual([]);
    expect(who({ assignedEmployeeId: null }, { ...mine, people: [] })).toEqual([]);
  });

  it('takes a job without an end as one hour', () => {
    expect(who({ scheduledStart: '2030-01-10T09:30:00.000Z', scheduledEnd: null })).toEqual(['Amy']);
    expect(who({ scheduledStart: at(9), scheduledEnd: null })).toEqual([]);
    expect(who({ scheduledStart: null, scheduledEnd: null })).toEqual([]);
    expect(who({}, { ...mine, scheduledStart: null, scheduledEnd: null })).toEqual([]);
  });
});

describe('the buttons that email a customer', () => {
  const now = Date.parse(at(0));
  const visit: Visit = { status: 'scheduled', scheduledStart: at(10), scheduledEnd: at(12) };
  const told = { visitEmailedAt: at(1), visitEmailedStart: at(10), visitEmailedEnd: at(12) };

  it('say what the email would', () => {
    expect(visitEmailLabel(visit, now)).toBe('Email the visit time');
    expect(visitEmailLabel({ ...visit, ...told }, now)).toBe('Email the time again');
    expect(visitEmailLabel({ ...visit, ...told, scheduledStart: at(9) }, now)).toBe('Email the new time');
    expect(visitEmailLabel({ ...visit, ...told, status: 'cancelled' }, now)).toBe('Email that it is cancelled');
  });

  it('are gone when there is nothing to tell', () => {
    expect(visitEmailLabel({ ...visit, status: 'cancelled', visitEmailedAt: at(1), visitEmailedStart: null }, now)).toBeNull();
    expect(visitEmailLabel({ ...visit, status: 'completed' }, now)).toBeNull();
    expect(visitEmailLabel({ ...visit, scheduledStart: null, scheduledEnd: null }, now)).toBeNull();
    expect(visitEmailLabel(visit, Date.parse(at(13)))).toBeNull();
  });

  it('offer "On my way" from the day before until the job is over', () => {
    expect(canBeOnTheWay(visit, now)).toBe(true);
    expect(canBeOnTheWay(visit, now - 5 * 86_400_000)).toBe(false);
    expect(canBeOnTheWay({ ...visit, status: 'completed' }, now)).toBe(false);
  });
});
