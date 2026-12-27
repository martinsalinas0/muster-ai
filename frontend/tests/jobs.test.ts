import { describe, expect, it } from 'vitest';
import { formatMoney, formatSchedule, jobQuery, jobsPath, readJobFilters, workersOf, type SharedJob } from '../src/lib/jobs';

const read = (query: string) => readJobFilters(new URLSearchParams(query));

describe('job filters in the page address', () => {
  it('survives a round trip, including special characters', () => {
    const filters = { search: '50% & "oak" #2', status: 'in_progress' as const, page: 3 };
    expect(read(jobQuery(filters))).toEqual(filters);
  });

  it('asks the API for a list the dashboard counts, in the device time zone', () => {
    const late = { search: '', status: 'late' as const, page: 2 };
    expect(read(jobQuery(late))).toEqual(late);
    expect(jobsPath(late, 'America/Chicago')).toBe('/jobs?page=2&view=late&timeZone=America%2FChicago');
    expect(jobsPath({ ...late, status: 'new', page: 1 })).toBe('/jobs?status=new');
  });

  it('leaves defaults out', () => {
    expect(jobQuery({ search: '', status: '', page: 1 })).toBe('');
  });

  it('ignores values the API would refuse', () => {
    const defaults = { search: '', status: '', page: 1 };
    for (const query of ['status=junk', 'page=0', 'page=-2', 'page=1.5', 'page=abc', 'page=99999999999', 'search=%20']) {
      expect(read(query)).toEqual(defaults);
    }
    expect(read(`search=${'x'.repeat(300)}`).search).toHaveLength(200);
  });
});

describe('formatting', () => {
  it('shows cents as dollars', () => {
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(123456)).toBe('$1,234.56');
  });

  it('handles every combination of dates', () => {
    const start = '2027-01-05T15:00:00.000Z';
    const end = '2027-01-05T17:00:00.000Z';
    expect(formatSchedule(null, null)).toBeNull();
    expect(formatSchedule(start, null)).toContain('2027');
    expect(formatSchedule(null, end)).toMatch(/^By /);
    expect(formatSchedule(start, end)!.length).toBeGreaterThan(formatSchedule(start, null)!.length);
  });
});

describe('who is coming', () => {
  it('names everyone assigned, and no one when there is no one', () => {
    const job = {} as SharedJob;
    expect(workersOf(job)).toBe('');
    expect(workersOf({ ...job, contractorName: 'Hill Country', assignedEmployeeName: null })).toBe('Hill Country');
    expect(workersOf({ ...job, contractorName: 'Hill Country', assignedEmployeeName: 'Marcus' })).toBe(
      'Marcus, Hill Country',
    );
  });
});
