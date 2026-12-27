import { describe, expect, it } from 'vitest';
import type { Line } from '../src/lib/invoices';
import {
  addFromList,
  pricesHref,
  pricesPath,
  readPriceFilters,
  readPriceForm,
  toPriceListBody,
  type PriceListItem,
} from '../src/lib/price-list';

const valve: PriceListItem = { id: 'v', kind: 'part', name: 'Valve', unitPriceCents: 1250, taxable: false, isActive: true };
const line = (more: Partial<Line> = {}): Line => ({ key: 0, description: '', quantity: '1', unitPrice: '', taxable: true, ...more });
const added = { description: 'Valve', quantity: '1', unitPrice: '12.50', taxable: false };

describe('adding from the price list', () => {
  it('fills in an empty last line, and otherwise adds one', () => {
    expect(addFromList([line()], valve)).toEqual([{ key: 1, ...added }]);
    const typed = line({ key: 4, description: 'Labor' });
    expect(addFromList([typed], valve)).toEqual([typed, { key: 5, ...added }]);
    expect(addFromList([], valve)).toEqual([{ key: 0, ...added }]);
  });

  it('saves only a finished line', () => {
    expect(toPriceListBody(line({ description: ' Valve ', unitPrice: '$12.5' }))).toEqual({
      name: 'Valve',
      unitPriceCents: 1250,
      taxable: true,
    });
    for (const more of [{}, { description: 'Valve' }, { unitPrice: '5' }, { description: 'x'.repeat(201), unitPrice: '5' }]) {
      expect(toPriceListBody(line(more))).toBeNull();
    }
  });
});

describe('the price list page', () => {
  it('reads its form', () => {
    expect(readPriceForm({ name: ' Valve ', unitPriceCents: '12.50', taxable: 'on' })).toEqual({
      body: { name: 'Valve', unitPriceCents: 1250, taxable: true },
    });
    expect(readPriceForm({ name: 'Free', unitPriceCents: '0' })).toEqual({
      body: { name: 'Free', unitPriceCents: 0, taxable: false },
    });
    expect(readPriceForm({ name: '', unitPriceCents: '' })).toEqual({
      errors: { name: 'Enter a name', unitPriceCents: 'Enter a price' },
    });
    expect(readPriceForm({ name: 'A', unitPriceCents: 'abc' })).toHaveProperty('errors.unitPriceCents');
  });

  it('keeps its filters in the address', () => {
    const filters = { search: 'a b', removed: true, page: 2 };
    const href = pricesHref('parts', filters);
    expect(href).toBe('/price-list/parts?search=a+b&removed=true&page=2');
    expect(readPriceFilters(new URL(href, 'https://muster.test').searchParams)).toEqual(filters);
    expect(pricesHref('services', {})).toBe('/price-list/services');
    expect(pricesPath('parts', filters)).toBe('/price-list?kind=part&isActive=false&page=2&search=a+b');
  });
});
