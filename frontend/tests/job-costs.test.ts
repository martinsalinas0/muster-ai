import { expect, it } from 'vitest';
import { readCostForm, type JobCost } from '../src/lib/job-costs';

const cost = { id: 'c', kind: 'part', description: 'Breaker', amountCents: 1500 } as JobCost;

it('reads a cost, and only what changed when editing', () => {
  const typed = { kind: 'part', description: ' Breaker ', amountCents: '$15' };
  expect(readCostForm(typed)).toEqual({ body: { kind: 'part', description: 'Breaker', amountCents: 1500 } });
  expect(readCostForm(typed, cost)).toEqual({ body: {} });
  expect(readCostForm({ ...typed, kind: 'other', description: '' }, cost)).toEqual({ body: { kind: 'other', description: null } });
});

it('needs an amount above zero', () => {
  for (const amountCents of ['', '0', '0.00', '-5', 'abc']) expect(readCostForm({ kind: 'part', amountCents })).toHaveProperty('errors.amountCents');
});
