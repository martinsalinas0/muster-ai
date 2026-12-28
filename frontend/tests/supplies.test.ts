import { expect, it } from 'vitest';
import { quantityText, readSupplyForm, readWhen, shoppingList, suppliesPath, whenHref, WHENS, type SupplyOfJob } from '../src/lib/supplies';

it('asks for the days of a week, which starts on Sunday', () => {
  const wednesday = new Date(2026, 11, 30);
  expect(suppliesPath('week', wednesday, 'America/Chicago')).toBe('/supplies?to=2027-01-02&timeZone=America%2FChicago');
  expect(suppliesPath('next', wednesday, 'UTC')).toBe('/supplies?from=2027-01-03&to=2027-01-09&timeZone=UTC');
  expect(suppliesPath('all', wednesday, 'UTC')).toBe('/supplies');
  expect(suppliesPath('undated', wednesday, 'UTC')).toBe('/supplies?hasDate=false');
});

it('keeps the choice in the address', () => {
  for (const when of WHENS) expect(readWhen(new URL(whenHref(when), 'https://muster.test').searchParams)).toBe(when);
  expect(readWhen(new URLSearchParams('when=never'))).toBe('week');
});

it('adds up the same thing for several jobs', () => {
  const supply = (id: string, name: string, quantity: number, gotAt: string | null = null) => ({ id, name, quantity, gotAt }) as SupplyOfJob;
  const { toGet, got } = shoppingList([supply('1', 'Valve', 1), supply('2', 'Air  filter', 2), supply('3', 'air filter ', 3), supply('4', 'Air filter', 5, 'now')]);
  expect(toGet.map(({ name, quantity, supplies }) => [name, quantity, supplies.map(({ id }) => id)])).toEqual([
    ['Air  filter', 5, ['2', '3']],
    ['Valve', 1, ['1']],
  ]);
  expect(got.map(({ quantity }) => quantity)).toEqual([5]);
  expect([quantityText(1, 'Valve'), quantityText(3, 'Valve')]).toEqual(['Valve', '3 x Valve']);
});

it('reads the form', () => {
  expect(readSupplyForm({ name: ' Valve ', quantity: '2' })).toEqual({ body: { name: 'Valve', quantity: 2 } });
  expect(readSupplyForm({ name: 'Valve', quantity: '' })).toEqual({ body: { name: 'Valve', quantity: 1 } });
  expect(readSupplyForm({ name: ' ' })).toHaveProperty('errors.name');
  for (const quantity of ['0', '-1', '1.5', '10000', 'x']) expect(readSupplyForm({ name: 'Valve', quantity })).toHaveProperty('errors.quantity');
});
