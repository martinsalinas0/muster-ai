import { expect, it } from 'vitest';
import { fitInside } from '../src/lib/logo';

it('shrinks a logo to its box without stretching or enlarging it', () => {
  expect(fitInside(1000, 500, 400, 400)).toEqual({ width: 400, height: 200 });
  expect(fitInside(500, 1000, 400, 200)).toEqual({ width: 100, height: 200 });
  expect(fitInside(50, 20, 400, 200)).toEqual({ width: 50, height: 20 });
  expect(fitInside(10000, 1, 400, 200)).toEqual({ width: 400, height: 1 });
});
