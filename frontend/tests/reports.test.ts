import { expect, it } from 'vitest';
import { calledBackText, shareText, daysText, gapsText, lateText, methodText, moneyPath, monthText, niceTop, owedPath, profitPath, reportPath, shortMonth, wholeDollars, yesText } from '../src/lib/reports';

const totals = { jobs: 4, priceCents: 0, costCents: 0, profitCents: 0, withoutPrice: 0, withoutCosts: 0 };

it('writes the address and the month', () => {
  expect(profitPath({ from: '2027-01-01', to: '2027-01-31' }, 'UTC')).toBe('/reports/profit?from=2027-01-01&to=2027-01-31&timeZone=UTC');
  expect(monthText('2027-01')).toBe('January 2027');
});

it('says what the numbers leave out', () => {
  expect(gapsText(totals)).toEqual([]);
  expect(gapsText({ ...totals, withoutPrice: 1, withoutCosts: 2 })).toEqual([
    '2 jobs have no costs entered, so the whole price counts as profit.',
    '1 job has no price and is left out.',
  ]);
});

it('writes the other addresses, with a time zone only where it matters', () => {
  const range = { from: '2027-01-01', to: '2027-01-31' };
  expect(moneyPath(range)).toBe('/reports/money?from=2027-01-01&to=2027-01-31');
  expect(owedPath('UTC')).toBe('/reports/owed?timeZone=UTC');
  expect(reportPath('jobs', range, 'UTC')).toBe('/reports/jobs?from=2027-01-01&to=2027-01-31&timeZone=UTC');
});

it('says numbers in words', () => {
  expect([null, 0.2, 1, 6.04, 12.35].map(daysText)).toEqual(['None yet', 'Under a day', '1 day', '6 days', '12.4 days']);
  expect(lateText({ daysLate: 1, dueOn: '2027-01-31' })).toBe('1 day late');
  expect(lateText({ daysLate: 0, dueOn: '2027-01-31' })).toBe('due Jan 31, 2027');
  expect([methodText('bank_transfer'), methodText(null)]).toEqual(['Bank transfer', 'Not recorded']);
  expect([shortMonth('2027-01'), wholeDollars(1_250_000)]).toEqual(['Jan', '$12,500']);
});

it('ends a chart at a round number that nothing goes over', () => {
  expect([4, 5, 10, 11, 41, 99, 1_234_567].map(niceTop)).toEqual([4, 6, 10, 20, 60, 100, 2_000_000]);
});

it('says how many of the answered quotes got a yes', () => {
  const outcome = (outcome: 'accepted' | 'declined' | 'waiting', quotes: number) => ({ outcome, quotes, cents: 0 });
  expect(yesText([outcome('accepted', 2), outcome('declined', 1), outcome('waiting', 9)])).toBe('67%');
  expect(yesText([outcome('accepted', 0), outcome('declined', 1)])).toBe('0%');
  expect(yesText([outcome('waiting', 1)])).toBe('None yet');
});

it('says how many jobs needed a callback', () => {
  expect(calledBackText({ jobs: 1, calledBack: 1 })).toBe('1 of 1 job needed a callback');
  expect([[0, 0], [5, 0], [1000, 1], [1000, 999], [3, 1], [2, 2]].map(([jobs, calledBack]) => shareText({ jobs: jobs!, calledBack: calledBack! }))).toEqual(['0%', '0%', '1%', '99%', '33%', '100%']);
});
