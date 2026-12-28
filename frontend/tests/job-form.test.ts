import { describe, expect, it } from 'vitest';
import { callbackValues, fromLocalInput, jobValues, lengthBetween, moveEnd, readQuickEdit, parsePrice, priceText, readJobForm, repeatChoices, toLocalInput } from '../src/lib/job-form';
import type { Job } from '../src/lib/jobs';

const job: Job = {
  id: 'job',
  customerId: 'customer',
  customerName: 'Olivia',
  contractorId: 'contractor',
  contractorName: 'Hill Country',
  assignedEmployeeId: null,
  assignedEmployeeName: null,
  crew: [{ kind: 'employee', id: 'amy', name: 'Amy' }],
  title: 'Leak',
  description: 'Line one\nLine two',
  status: 'scheduled',
  scheduledStart: '2027-01-05T15:00:42.123Z',
  scheduledEnd: '2027-01-05T17:00:00.000Z',
  placeId: 'main',
  place: { label: 'Main address', isMain: true, contactName: null, contactPhone: null, entryNote: null },
  serviceAddress: '1 Main St',
  amountCents: 2000,
  completedAt: null,
  repeat: null,
  nextJobId: null,
  callbackOfId: null,
  callbackOfTitle: null,
  visitEmailedAt: null,
  visitEmailedStart: null,
  visitEmailedEnd: null,
  onTheWayEmailedAt: null,
  reportEmailedAt: null,
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
};

const edit = (changes: Partial<Record<string, string>>) =>
  readJobForm({ ...jobValues(job), ...changes } as Record<string, string>, job);

describe('a callback', () => {
  it('starts from the first job, and is free', () => {
    const typed = { ...jobValues(), ...callbackValues(job), customerId: 'customer' };
    expect(readJobForm(typed)).toMatchObject({
      body: { title: 'Return visit: Leak', serviceAddress: '1 Main St', amountCents: 0, callbackOfId: 'job', description: null, status: 'new' },
    });
    expect(callbackValues({ ...job, title: 'x'.repeat(200) }).title).toHaveLength(200);
  });

  it('is only sent when it changed', () => {
    const visit = { ...job, callbackOfId: 'first', callbackOfTitle: 'Leak' };
    expect(readJobForm(jobValues(visit), visit)).toEqual({ body: {} });
    expect(readJobForm({ ...jobValues(visit), callbackOfId: '' }, visit)).toEqual({ body: { callbackOfId: null } });
    expect(readQuickEdit({ assignedEmployeeId: 'e' }, visit)).toEqual({ body: { assignedEmployeeId: 'e' } });
  });
});

describe('assigning and scheduling on the job page', () => {
  it('sends only what changed', () => {
    expect(readQuickEdit({ assignedEmployeeId: 'e', contractorId: 'contractor' }, job)).toEqual({ body: { assignedEmployeeId: 'e' } });
    expect(readQuickEdit({ assignedEmployeeId: '', contractorId: '' }, job)).toEqual({ body: { contractorId: null } });
    expect(readQuickEdit({ crew: 'employee:amy contractor:bob' }, job)).toEqual({
      body: { crew: [{ kind: 'employee', id: 'amy' }, { kind: 'contractor', id: 'bob' }] },
    });
    // The main contractor is not listed twice.
    expect(readQuickEdit({ crew: 'contractor:contractor' }, job)).toEqual({ body: { crew: [] } });
    const { scheduledStart, scheduledEnd } = jobValues(job);
    expect(readQuickEdit({ scheduledStart, scheduledEnd }, job)).toEqual({ body: {} });
  });

  it('marks a new job as scheduled once it has a start, and no other', () => {
    const plain = { ...job, status: 'new' as const, scheduledStart: null, scheduledEnd: null };
    const start = '2027-02-01T09:00';
    expect(readQuickEdit({ scheduledStart: start, scheduledEnd: '' }, plain)).toEqual({
      body: { scheduledStart: fromLocalInput(start), status: 'scheduled' },
    });
    expect(readQuickEdit({ assignedEmployeeId: 'e', contractorId: '' }, plain)).toEqual({
      body: { assignedEmployeeId: 'e', contractorId: null },
    });
    const started = readQuickEdit({ scheduledStart: start, scheduledEnd: '' }, { ...job, status: 'in_progress' });
    expect('body' in started && started.body).not.toHaveProperty('status');
  });

  it('sends the address along with a new place, even when it reads the same', () => {
    expect(edit({ placeId: 'cabin' })).toEqual({ body: { placeId: 'cabin', serviceAddress: '1 Main St' } });
    expect(edit({ placeId: '', serviceAddress: 'The barn' })).toEqual({ body: { placeId: null, serviceAddress: 'The barn' } });
    expect(edit({ title: 'Other' })).toEqual({ body: { title: 'Other' } });
  });

  it('refuses an end before the start, and a repeating job without a start', () => {
    expect(readQuickEdit({ scheduledStart: '2027-02-01T09:00', scheduledEnd: '2027-02-01T08:00' }, job)).toHaveProperty('errors.scheduledEnd');
    const repeating = { ...job, repeat: { every: 1, unit: 'week' as const, timeZone: 'UTC' } };
    expect(readQuickEdit({ scheduledStart: '', scheduledEnd: '' }, repeating)).toHaveProperty('errors.scheduledStart');
  });

  it('keeps the length of a job that moves', () => {
    const length = lengthBetween('2027-01-05T09:00', '2027-01-05T11:30');
    expect(moveEnd('2027-01-31T23:00', '2027-01-05T11:30', length)).toBe('2027-02-01T01:30');
    // The clocks change on this day in much of the United States.
    expect(moveEnd('2027-03-14T01:00', '2027-01-05T11:30', length)).toBe('2027-03-14T03:30');
    expect(moveEnd('', 'x', length)).toBe('x');
    expect(moveEnd('2027-01-31T23:00', '', null)).toBe('');
    expect(moveEnd('9999-12-31T23:00', '2027-01-05T11:30', length)).toBe('2027-01-05T11:30');
    expect(lengthBetween('', '2027-01-05T11:30')).toBeNull();
  });
});

describe('prices', () => {
  it('reads dollars without losing a cent', () => {
    const cases: [string, number | null][] = [
      ['19.99', 1999],
      ['1.15', 115],
      ['0', 0],
      ['', null],
      ['  ', null],
      ['$1,234.5', 123450],
      ['.5', 50],
      ['7.', 700],
      ['21474836.47', 2_147_483_647],
    ];
    for (const [text, cents] of cases) expect(parsePrice(text), text).toEqual({ cents });
  });

  it('refuses anything else', () => {
    for (const text of ['-5', '1.999', 'abc', '.', '$', '1,23', '1e3', '21474836.48', '9'.repeat(400)]) {
      expect(parsePrice(text), text).toHaveProperty('error');
    }
  });

  it('survives a round trip', () => {
    for (const cents of [null, 0, 5, 1999, 2_147_483_647]) expect(parsePrice(priceText(cents))).toEqual({ cents });
  });
});

describe('times', () => {
  it('survive a round trip in any time of year', () => {
    for (const iso of ['2027-01-05T15:30:00.000Z', '2027-07-05T03:05:00.000Z']) {
      expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    }
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
  });
});

describe('a new job', () => {
  it('sends every field, with blanks as null', () => {
    expect(readJobForm({ ...jobValues(), title: ' Leak ', customerId: 'customer' })).toEqual({
      body: {
        title: 'Leak',
        customerId: 'customer',
        assignedEmployeeId: null,
        contractorId: null,
        crew: [],
        placeId: null,
        scheduledStart: null,
        scheduledEnd: null,
        serviceAddress: null,
        amountCents: null,
        description: null,
        status: 'new',
        repeat: null,
        callbackOfId: null,
      },
    });
  });

  it('needs a title and a customer', () => {
    const read = readJobForm({ ...jobValues(), title: '  ' });
    expect(Object.keys('errors' in read ? read.errors : {})).toEqual(['title', 'customerId']);
  });
});

describe('editing a job', () => {
  it('sends nothing when nothing changed', () => {
    expect(edit({})).toEqual({ body: {} });
    expect(edit({ amountCents: '$20', description: 'Line one\r\nLine two' })).toEqual({ body: {} });
  });

  it('sends only what changed', () => {
    expect(edit({ title: 'Big leak', amountCents: '19.99' })).toEqual({ body: { title: 'Big leak', amountCents: 1999 } });
  });

  it('clears fields with null', () => {
    expect(edit({ contractorId: '', scheduledEnd: '', amountCents: '', description: '' })).toEqual({
      body: { contractorId: null, scheduledEnd: null, amountCents: null, description: null },
    });
  });

  it('refuses an end before the start, counting hidden seconds', () => {
    expect(edit({ scheduledEnd: toLocalInput('2027-01-05T15:00:00.000Z') })).toHaveProperty('errors.scheduledEnd');
    expect(edit({ scheduledEnd: toLocalInput('2027-01-05T15:01:00.000Z') })).toHaveProperty('body.scheduledEnd');
  });
});

describe('a job that repeats', () => {
  const quarterly: Job = { ...job, repeat: { every: 3, unit: 'month', timeZone: 'America/Chicago' } };

  it('is read with the time zone of the device', () => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(edit({ repeat: '2 week' })).toEqual({ body: { repeat: { every: 2, unit: 'week', timeZone } } });
  });

  it('is left alone when unchanged, and stopped with null', () => {
    expect(readJobForm(jobValues(quarterly), quarterly)).toEqual({ body: {} });
    expect(readJobForm({ ...jobValues(quarterly), repeat: '' }, quarterly)).toEqual({ body: { repeat: null } });
  });

  it('needs a start', () => {
    expect(edit({ repeat: '1 week', scheduledStart: '', scheduledEnd: '' })).toHaveProperty('errors.scheduledStart');
  });

  it('offers the usual rhythms, and its own', () => {
    expect(repeatChoices().map((c) => c.label)).toEqual([
      'Every week',
      'Every 2 weeks',
      'Every month',
      'Every 3 months',
      'Every 6 months',
      'Every year',
    ]);
    const own = repeatChoices({ ...job, repeat: { every: 5, unit: 'week', timeZone: 'UTC' } });
    expect(own.at(-1)).toEqual({ value: '5 week', label: 'Every 5 weeks' });
  });
});
