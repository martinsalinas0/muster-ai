import type { Line } from './invoices';
import { parsePrice, priceText } from './job-form';

export interface PriceListItem {
  id: string;
  kind: 'service' | 'part';
  name: string;
  unitPriceCents: number;
  taxable: boolean;
  isActive: boolean;
}

/** The two lists, by their page address. */
export const PRICE_LISTS = {
  services: { kind: 'service', title: 'Services', one: 'service' },
  parts: { kind: 'part', title: 'Parts', one: 'part' },
} as const;
export type PriceList = keyof typeof PRICE_LISTS;

export const isPriceList = (text: string): text is PriceList => Object.hasOwn(PRICE_LISTS, text);

export interface PriceFilters {
  search: string;
  removed: boolean;
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readPriceFilters(params: { get(name: string): string | null }): PriceFilters {
  const page = params.get('page') ?? '';
  return {
    search: (params.get('search') ?? '').trim().slice(0, 200),
    removed: params.get('removed') === 'true',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

export function pricesHref(list: PriceList, { search = '', removed = false, page = 1 }: Partial<PriceFilters>): string {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (removed) params.set('removed', 'true');
  if (page > 1) params.set('page', String(page));
  return `/price-list/${list}${params.size > 0 ? `?${params}` : ''}`;
}

/** The same for the API. */
export function pricesPath(list: PriceList, { search, removed, page }: PriceFilters): string {
  const params = new URLSearchParams({ kind: PRICE_LISTS[list].kind, isActive: String(!removed), page: String(page) });
  if (search) params.set('search', search);
  return `/price-list?${params}`;
}

/** Turns the form into an API request, or into messages by field. */
export function readPriceForm(
  submitted: Record<string, string>,
): { body: Pick<PriceListItem, 'name' | 'unitPriceCents' | 'taxable'> } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = (submitted.name ?? '').trim();
  const price = parsePrice(submitted.unitPriceCents ?? '');
  const unitPriceCents = 'cents' in price ? price.cents : null;
  if (!name) errors.name = 'Enter a name';
  if ('error' in price) errors.unitPriceCents = price.error;
  else if (unitPriceCents === null) errors.unitPriceCents = 'Enter a price';
  if (unitPriceCents === null || !name) return { errors };
  return { body: { name, unitPriceCents, taxable: submitted.taxable === 'on' } };
}

export const nextKey = (lines: readonly Line[]) => Math.max(-1, ...lines.map((line) => line.key)) + 1;

/** Adds a line for a service or part, in place of a last line nobody has filled in. */
export function addFromList(lines: readonly Line[], item: PriceListItem): Line[] {
  const last = lines.at(-1);
  const kept = last && !last.description.trim() && !last.unitPrice.trim() ? lines.slice(0, -1) : lines;
  return [
    ...kept,
    {
      key: nextKey(lines),
      description: item.name,
      quantity: '1',
      unitPrice: priceText(item.unitPriceCents),
      taxable: item.taxable,
    },
  ];
}

const MAX_NAME = 200;

/** What a line would be on the price list, or null while it is not finished. */
export function toPriceListBody(line: Line) {
  const name = line.description.trim();
  const price = parsePrice(line.unitPrice);
  if (!name || name.length > MAX_NAME || !('cents' in price) || price.cents === null) return null;
  return { name, unitPriceCents: price.cents, taxable: line.taxable };
}
