import { expect, it } from 'vitest';
import { sortProblems, type JobProblem } from '../src/lib/job-problems';

it('keeps what still needs someone apart from what was sorted', () => {
  const problem = (id: string, resolvedAt: string | null) => ({ id, resolvedAt }) as JobProblem;
  const { open, sorted } = sortProblems([problem('a', null), problem('b', '2026-12-27T10:00:00Z'), problem('c', null)]);
  expect(open.map(({ id }) => id)).toEqual(['a', 'c']);
  expect(sorted.map(({ id }) => id)).toEqual(['b']);
  expect(sortProblems([])).toEqual({ open: [], sorted: [] });
});
