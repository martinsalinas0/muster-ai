import { describe, expect, it } from 'vitest';
import { makeAndModel, readEquipmentForm, warrantyText, type Equipment } from '../src/lib/equipment';

const heater: Equipment = {
  id: 'e', name: 'Water heater', make: 'Acme', model: null, serialNumber: 'SN9', location: null,
  installedOn: '2024-01-05', warrantyUntil: '2030-01-05', isActive: true, notes: 'By the door',
};
const typed = {
  name: 'Water heater', make: 'Acme', model: '', serialNumber: 'SN9', location: '',
  installedOn: '2024-01-05', warrantyUntil: '2030-01-05', notes: 'By the door', isActive: 'on',
};

describe('the warranty', () => {
  it.each([
    ['2026-12-27', 'Under warranty until Dec 27, 2026'],
    ['2026-12-26', 'Under warranty until Dec 26, 2026'],
    ['2026-12-25', 'Warranty ended Dec 25, 2026'],
    [null, null],
  ])('ending %s', (warrantyUntil, text) => {
    expect(warrantyText({ warrantyUntil }, '2026-12-26')).toBe(text);
  });
});

describe('the equipment form', () => {
  it('sends everything for a new one, with blanks as null', () => {
    expect(readEquipmentForm(typed, true)).toEqual({
      body: { ...typed, model: null, location: null, isActive: undefined },
    });
  });

  it('never sends what a contractor may not set', () => {
    const read = readEquipmentForm(typed, false);
    expect('body' in read && Object.keys(read.body)).not.toEqual(expect.arrayContaining(['notes']));
    expect(readEquipmentForm({ ...typed, notes: 'x', isActive: undefined as never }, false, heater)).toEqual({ body: {} });
  });

  it('sends only changes when editing', () => {
    expect(readEquipmentForm(typed, true, heater)).toEqual({ body: {} });
    const { isActive: _, ...unticked } = typed;
    expect(readEquipmentForm({ ...unticked, model: 'W2', make: '' }, true, heater)).toEqual({
      body: { model: 'W2', make: null, isActive: false },
    });
  });

  it('says what is wrong', () => {
    expect(readEquipmentForm({ ...typed, name: ' ', warrantyUntil: '2023-01-01' }, true)).toEqual({
      errors: { name: 'Say what it is', warrantyUntil: 'This is before the install date' },
    });
  });
});

it('names the make and model', () => {
  expect(makeAndModel(heater)).toBe('Acme');
  expect(makeAndModel({ make: 'Acme', model: 'W2' })).toBe('Acme W2');
});
