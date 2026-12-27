import { describe, expect, it } from 'vitest';
import { placeName, placeText, readPlaceForm, startPlace, type Place } from '../src/lib/places';

const place = (more: Partial<Place>): Place => ({
  id: 'p', customerId: 'c', isMain: false, label: '22 Oak St', name: null, address: '22 Oak St, Salem',
  addressLine1: '22 Oak St', addressLine2: null, city: 'Salem', state: null, postalCode: null,
  contactName: null, contactPhone: null, entryNote: null, isActive: true, ...more,
});
const main = place({ id: 'm', isMain: true, label: 'Main address', address: '1 Home St' });
const sold = place({ id: 's', address: '3 Sold St', isActive: false });

it('says which place it is', () => {
  expect(placeText(place({ name: 'Duplex' }))).toBe('Duplex: 22 Oak St, Salem');
  expect(placeText(place({}))).toBe('22 Oak St, Salem');
  expect(placeText(main)).toBe('Main address: 1 Home St');
  expect(placeText({ ...main, address: null })).toBe('Main address: no address yet');
  expect([placeName('Duplex'), placeName('Main address'), placeName(null), placeName(undefined)]).toEqual(['Duplex', null, null, null]);
});

describe('the place a form starts with', () => {
  it('is the only one, but is never guessed among several', () => {
    expect(startPlace([main], '', '')).toBe(main);
    expect(startPlace([main, sold], '', '')).toBe(main);
    expect(startPlace([main, place({})], '', '')).toBeNull();
    expect(startPlace([], '', '')).toBeNull();
  });

  it('is the one asked for, or the one at the address already there', () => {
    const all = [main, place({}), sold];
    expect(startPlace(all, 'p', '1 Home St')?.id).toBe('p');
    expect(startPlace(all, '', ' 22 OAK st, salem ')?.id).toBe('p');
    expect(startPlace(all, '', 'Elsewhere')).toBeNull();
    // A typed address is never replaced by the only place.
    expect(startPlace([main], '', 'Elsewhere')).toBeNull();
    expect(startPlace(all, '', '3 Sold St')).toBeNull();
  });
});

describe('the form of a place', () => {
  it('needs an address, except for the main one', () => {
    expect(readPlaceForm({ name: 'x', addressLine1: ' ' })).toHaveProperty('errors.addressLine1');
    expect(readPlaceForm({ name: 'Home', addressLine1: 'ignored' }, main)).toEqual({ body: { name: 'Home' } });
  });

  it('sends everything for a new place, and only the changes for an old one', () => {
    const { body } = readPlaceForm({ addressLine1: ' 5 Elm ', entryNote: 'a\r\nb' }) as { body: object };
    expect(body).toMatchObject({ addressLine1: '5 Elm', entryNote: 'a\nb', name: '' });
    const same = { addressLine1: '22 Oak St', city: 'Salem' };
    expect(readPlaceForm(same, place({}))).toEqual({ body: {} });
    expect(readPlaceForm({ ...same, city: '' }, place({}))).toEqual({ body: { city: '' } });
  });
});
