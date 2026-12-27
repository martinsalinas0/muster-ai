import { describe, expect, it } from 'vitest';
import { readChecklistForm, untickedText } from '../src/lib/checklists';

describe('the checklist form', () => {
  it('reads one step per line, without empty lines', () => {
    expect(readChecklistForm({ name: ' Install ', items: 'Shut off water\r\n\r\n  Test  \n' })).toEqual({
      body: { name: 'Install', items: ['Shut off water', 'Test'] },
    });
  });

  it('says what is wrong', () => {
    expect(readChecklistForm({ name: ' ', items: ' \n ' })).toEqual({ errors: { name: 'Enter a name', items: 'Enter at least one step' } });
    expect(readChecklistForm({ name: 'A', items: 'x\n'.repeat(51) })).toEqual({ errors: { items: 'Use at most 50 steps. There are 51' } });
    expect(readChecklistForm({ name: 'A', items: `ok\n${'x'.repeat(301)}` })).toEqual({
      errors: { items: 'Step 2 is too long. Use at most 300 characters' },
    });
  });
});

it('counts what is left before a job is completed', () => {
  const [done, open] = [{ doneAt: '2026-12-26T10:00:00Z' }, { doneAt: null }];
  expect(untickedText([])).toBe('');
  expect(untickedText([done])).toBe('');
  expect(untickedText([done, open])).toBe('1 step is not ticked');
  expect(untickedText([open, open])).toBe('2 steps are not ticked');
});
