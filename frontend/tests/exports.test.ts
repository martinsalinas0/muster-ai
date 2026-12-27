import { expect, it } from 'vitest';
import { exportFileName, exportPath, rangeOf, rangeProblem } from '../src/lib/exports';

it('knows the first and last day of each period', () => {
  const january = new Date(2028, 0, 31);
  expect(rangeOf('this-month', january)).toEqual({ from: '2028-01-01', to: '2028-01-31' });
  expect(rangeOf('last-month', january)).toEqual({ from: '2027-12-01', to: '2027-12-31' });
  expect(rangeOf('last-month', new Date(2028, 2, 31))).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  expect(rangeOf('this-year', january)).toEqual({ from: '2028-01-01', to: '2028-12-31' });
  expect(rangeOf('last-year', january)).toEqual({ from: '2027-01-01', to: '2027-12-31' });
});

it('explains dates that will not work', () => {
  expect(rangeProblem({ from: '', to: '2026-01-01' })).toBe('Choose both dates.');
  expect(rangeProblem({ from: '2026-01-02', to: '2026-01-01' })).toBe('The last day is before the first.');
  expect(rangeProblem({ from: '2024-01-01', to: '2026-01-02' })).toMatch(/two years/);
  expect(rangeProblem({ from: '2024-01-01', to: '2026-01-01' })).toBeNull();
});

it('leaves the dates out for customers', () => {
  const range = { from: '2026-01-01', to: '2026-01-31' };
  expect(exportPath('customers', range)).toBe('/exports/customers');
  expect(exportPath('payments', range)).toBe('/exports/payments?from=2026-01-01&to=2026-01-31');
  expect(exportFileName('payments', range)).toBe('payments-2026-01-01-to-2026-01-31.csv');
});
