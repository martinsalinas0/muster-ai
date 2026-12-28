import { expect, it } from 'vitest';
import { byContractor, payHref, payPath, readPayState, totalOf, type Pay } from '../src/lib/contractor-pay';
import { readCostForm, type JobCost } from '../src/lib/job-costs';

const pay = (id: string, contractorId: string, contractorName: string, amountCents: number) =>
  ({ id, contractorId, contractorName, amountCents }) as Pay;

it('groups pay by contractor, and keeps two with the same name apart', () => {
  const all = [pay('1', 'b', 'Sam', 100), pay('2', 'a', 'Ann', 50), pay('3', 'b', 'Sam', 25), pay('4', 'c', 'Sam', 1)];
  const groups = byContractor(all);
  expect(groups.map(({ id, pay: some }) => [id, totalOf(some)])).toEqual([['a', 50], ['b', 125], ['c', 1]]);
  expect(totalOf([])).toBe(0);
});

it('reads and makes addresses', () => {
  const range = { from: '2027-01-01', to: '2027-12-31' };
  expect(readPayState(new URLSearchParams('state=paid'))).toBe('paid');
  expect(readPayState(new URLSearchParams('state=nonsense'))).toBe('owed');
  expect(payHref('/pay', 'owed')).toBe('/pay');
  expect(payHref('/contractor-pay', 'paid', 'k')).toBe('/contractor-pay?state=paid&contractor=k');
  expect(payPath('/my/pay', 'owed', range)).toBe('/my/pay?state=owed');
  expect(payPath('/contractor-pay', 'paid', range, 'k')).toBe('/contractor-pay?state=paid&from=2027-01-01&to=2027-12-31&contractorId=k');
});

it('names the contractor only on a contractor cost', () => {
  const typed = { kind: 'contractor', amountCents: '200', contractorId: 'k' };
  const before = { kind: 'contractor', description: null, amountCents: 20_000, contractorId: 'k' } as JobCost;
  expect(readCostForm(typed)).toEqual({ body: { kind: 'contractor', description: null, amountCents: 20_000, contractorId: 'k' } });
  expect(readCostForm({ ...typed, contractorId: '' })).toHaveProperty('body.contractorId', null);
  expect(readCostForm({ ...typed, kind: 'part' })).not.toHaveProperty('body.contractorId');
  expect(readCostForm(typed, before)).toEqual({ body: {} });
  expect(readCostForm({ ...typed, kind: 'other' }, before)).toEqual({ body: { kind: 'other' } });
});
