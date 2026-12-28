import { describe, expect, it } from 'vitest';
import { historyLines } from '../src/lib/job-history';
import { formatTime } from '../src/lib/jobs';

const changed = (field: string, from: unknown, to: unknown) => historyLines({ action: 'changed', changes: [{ field, from, to }] })[0];

describe('a job history in words', () => {
  it('says what was set, changed, or removed', () => {
    const at = '2027-01-05T15:00:00.000Z';
    expect(changed('employee', null, 'Aisha Thompson')).toBe('Employee set to Aisha Thompson');
    expect(changed('status', 'new', 'in_progress')).toBe('Status changed from New to In progress');
    expect(changed('scheduledStart', at, null)).toBe(`Start removed (was ${formatTime(at)})`);
    expect(changed('amountCents', 0, 12345)).toBe('Price changed from $0.00 to $123.45');
    expect(changed('repeat', null, { every: 3, unit: 'month', timeZone: 'UTC' })).toBe('Repeats set to every 3 months');
    expect(changed('description', null, null)).toBe('Description changed');
    expect(changed('place', null, 'Oak St duplex')).toBe('Place set to Oak St duplex');
    expect(changed('callbackOf', null, 'Leak')).toBe('Marked as a callback for "Leak"');
    expect(changed('callbackOf', 'Leak', null)).toBe('No longer a callback (was for "Leak")');
    expect(changed('later', 1, 2)).toBe('Changed something else');
  });

  it('says how the job began and what was emailed', () => {
    expect(historyLines({ action: 'created', changes: [] })).toEqual(['Created the job']);
    expect(historyLines({ action: 'created', changes: [{ field: 'quote', from: null, to: 12 }] })).toEqual(['Created the job from quote #12']);
    expect(historyLines({ action: 'emailed', changes: [{ field: 'email', from: null, to: 'moved' }] })).toEqual(['Emailed the customer the new visit time']);
  });
});
