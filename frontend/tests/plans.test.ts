import { expect, it } from 'vitest';
import { PLANS, planOf, readPlan } from '../src/lib/plans';

it('reads the plan in an address, and ignores nonsense', () => {
  for (const { id } of PLANS) expect(planOf(readPlan(id) || 'personal').id).toBe(id);
  for (const value of ['free', '', undefined, ['pro']]) expect(readPlan(value)).toBe('');
});
