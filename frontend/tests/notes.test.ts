import { describe, expect, it } from 'vitest';
import { audienceOf, readNoteForm, type JobNote } from '../src/lib/notes';

const note: JobNote = {
  id: 'note',
  authorName: 'Dana',
  body: 'Bring the ladder\nGate code 4410',
  visibleToCustomer: false,
  visibleToContractor: true,
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
};

describe('the note form', () => {
  it('shares a new note with no one unless asked', () => {
    expect(readNoteForm({ body: ' Hello ' })).toEqual({
      body: 'Hello',
      visibleToCustomer: false,
      visibleToContractor: false,
    });
    expect(readNoteForm({ body: 'Hello', visibleToCustomer: 'on' })).toEqual({
      body: 'Hello',
      visibleToCustomer: true,
      visibleToContractor: false,
    });
  });

  it('refuses an empty note', () => {
    expect(readNoteForm({ body: ' \r\n ' })).toBeNull();
    expect(readNoteForm({ body: '' }, note)).toBeNull();
  });

  it('sends only what changed when editing', () => {
    const same = { body: 'Bring the ladder\r\nGate code 4410', visibleToContractor: 'on' };
    expect(readNoteForm(same, note)).toEqual({});
    expect(readNoteForm({ ...same, visibleToCustomer: 'on' }, note)).toEqual({ visibleToCustomer: true });
    expect(readNoteForm({ body: 'New text' }, note)).toEqual({ body: 'New text', visibleToContractor: false });
  });
});

describe('who can see a note', () => {
  it('names every audience', () => {
    const label = (visibleToCustomer: boolean, visibleToContractor: boolean) =>
      audienceOf({ visibleToCustomer, visibleToContractor });
    expect(label(false, false)).toBe('Internal');
    expect(label(true, false)).toBe('Shared with customer');
    expect(label(false, true)).toBe('Shared with contractor');
    expect(label(true, true)).toBe('Shared with customer and contractor');
  });
});
