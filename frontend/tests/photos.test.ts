import { describe, expect, it } from 'vitest';
import { addedMessage, photoName, sortPhotos, type Photo } from '../src/lib/photos';

const photo = (id: string, more: Partial<Photo> = {}): Photo => ({
  id,
  caption: null,
  uploadedByName: 'Aisha',
  createdAt: '2026-12-26T12:00:00Z',
  ...more,
});

describe('photos', () => {
  it('go to the right part of the page, and to the internal one when in doubt', () => {
    const sorted = sortPhotos([
      photo('profile', { fromProfile: true, visibleToCustomer: false }),
      photo('shared', { fromProfile: false, visibleToCustomer: true }),
      photo('internal', { fromProfile: false, visibleToCustomer: false }),
      photo('unknown'),
    ]);
    const ids = (list: Photo[]) => list.map((p) => p.id);
    expect(ids(sorted.fromProfile)).toEqual(['profile']);
    expect(ids(sorted.shared)).toEqual(['shared']);
    expect(ids(sorted.internal)).toEqual(['internal', 'unknown']);
  });

  it('are named by their caption, or else by who added them', () => {
    expect(photoName(photo('a', { caption: 'Heater' }))).toBe('Heater');
    expect(photoName(photo('a'))).toBe('Photo by Aisha');
  });

  it('say how many were added', () => {
    expect(addedMessage(1, 0)).toBe('1 photo added');
    expect(addedMessage(3, 1)).toBe('3 photos added. 1 photo could not be added.');
    expect(addedMessage(0, 2)).toBe('No photos added. 2 photos could not be added.');
  });
});
