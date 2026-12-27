import { describe, expect, it } from 'vitest';
import { expiryOf, paperFileName, paperProblems, readPaperForm, urgentLabels, type Paper } from '../src/lib/papers';

const TODAY = '2026-12-26';

describe('when a paper runs out', () => {
  it.each([
    ['2026-12-25', 'Expired Dec 25, 2026', 'expired'],
    ['2026-12-26', 'Expires today', 'soon'],
    ['2026-12-27', 'Expires tomorrow', 'soon'],
    ['2027-01-25', 'Expires in 30 days', 'soon'],
    ['2027-01-26', 'Good until Jan 26, 2027', 'fine'],
    [null, 'No expiry date', 'fine'],
  ])('%s', (date, text, level) => {
    expect(expiryOf(date, TODAY)).toEqual({ text, level });
  });

  it('labels only what needs someone to act', () => {
    const expiries = [{ kind: 'insurance', expiresOn: '2026-12-01' }, { kind: 'license', expiresOn: '2027-01-07' }, { kind: 'license', expiresOn: '2028-01-01' }] as const;
    expect(urgentLabels(expiries, TODAY).map(({ text }) => text)).toEqual(['Insurance expired Dec 1, 2026', 'License expires in 12 days']);
    expect(urgentLabels(undefined, TODAY)).toEqual([]);
  });
});

describe('the warning on a job', () => {
  const expiries = [{ kind: 'insurance', expiresOn: '2027-01-10' }] as const;
  it('goes by the day of the job, on which a paper may still be good', () => {
    expect(paperProblems(expiries, '2027-01-10', TODAY)).toEqual([]);
    expect(paperProblems(expiries, '2027-01-11', TODAY)).toEqual(['Insurance expires before this job, on Jan 10, 2027']);
    expect(paperProblems(expiries, null, TODAY)).toEqual([]);
  });

  it('says when it is already too late, but not for a job done before', () => {
    const old = [{ kind: 'license', expiresOn: '2026-12-01' }] as const;
    expect(paperProblems(old, null, TODAY)).toEqual(['License expired Dec 1, 2026']);
    expect(paperProblems(old, '2026-11-30', TODAY)).toEqual([]);
  });
});

describe('the form', () => {
  const paper: Paper = { id: 'p', kind: 'insurance', number: 'P-1', issuer: 'Acme', expiresOn: '2030-01-01', receivedOn: null, fileType: null };
  it('sends everything for a new one, and only changes afterwards', () => {
    const typed = { number: ' P-1 ', issuer: 'Acme', expiresOn: '' };
    expect(readPaperForm('insurance', typed)).toEqual({ body: { kind: 'insurance', number: 'P-1', issuer: 'Acme', expiresOn: null } });
    expect(readPaperForm('insurance', typed, paper)).toEqual({ body: { expiresOn: null } });
    expect(readPaperForm('insurance', {})).toEqual({ errors: { number: 'Fill in at least one of these' } });
  });

  it('sends nothing but the day for a W-9', () => {
    expect(readPaperForm('w9', { receivedOn: '2026-01-02', number: '123-45-6789' })).toEqual({ body: { kind: 'w9', receivedOn: '2026-01-02' } });
    expect(readPaperForm('w9', {})).toEqual({ errors: { receivedOn: 'Enter the day you received it' } });
  });
});

it('names a download after its contractor', () => {
  expect(paperFileName({ kind: 'insurance', fileType: 'pdf' }, 'Zoë O/Neil')).toBe('Zoë-O-Neil-insurance.pdf');
});
