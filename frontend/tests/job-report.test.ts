import { expect, it } from 'vitest';
import { reportSummary } from '../src/lib/job-report';

it('says what a report holds', () => {
  const photo = { caption: null };
  const note = { body: 'x', createdAt: '' };
  expect(reportSummary({ photos: [photo, photo], notes: [note] })).toBe('It has 2 photos and 1 note that you shared with the customer.');
  expect(reportSummary({ photos: [], notes: [note, note] })).toBe('It has 2 notes that you shared with the customer.');
  expect(reportSummary({ photos: [], notes: [] })).toMatch(/^No photos or notes/);
});
