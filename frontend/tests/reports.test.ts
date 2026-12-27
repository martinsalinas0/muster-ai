import { expect, it } from 'vitest';
import { gapsText, monthText, profitPath } from '../src/lib/reports';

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
