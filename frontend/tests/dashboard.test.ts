import { describe, expect, it } from 'vitest';
import { barWidths, dashboardPath, formatDollars, formatMonth } from '../src/lib/dashboard';

describe('dashboard', () => {
  it('asks for the device time zone, encoded', () => {
    expect(dashboardPath('America/Chicago')).toBe('/dashboard?timeZone=America%2FChicago');
    expect(dashboardPath('')).toBe('/dashboard');
  });

  it('names months without shifting them by the time zone', () => {
    expect(formatMonth('2026-12')).toBe('Dec 2026');
    expect(formatMonth('2027-01')).toBe('Jan 2027');
  });

  it('shows totals in whole dollars', () => {
    expect(formatDollars(123456)).toBe('$1,235');
  });

  it('scales bars to the largest value and keeps small ones visible', () => {
    expect(barWidths([0, 50, 100])).toEqual([0, 50, 100]);
    expect(barWidths([1, 100000])).toEqual([1, 100]);
    expect(barWidths([0, 0])).toEqual([0, 0]);
  });
});
