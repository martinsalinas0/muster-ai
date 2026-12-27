/** Somewhere a customer has work done. */
export interface OwnPlace {
  id: string;
  /** The customer's own address, which is changed on the customer. */
  isMain: boolean;
  /** Its name, or else the start of its address. */
  label: string;
  name: string | null;
  /** On one line. */
  address: string | null;
}

/** The same as staff see it. */
export interface Place extends OwnPlace {
  customerId: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  /** Who to call there, and how to get in. The customer never sees these. */
  contactName: string | null;
  contactPhone: string | null;
  entryNote: string | null;
  isActive: boolean;
}

/** Such as "Oak St duplex: 22 Oak St, Salem". */
export function placeText({ isMain, name, address }: OwnPlace): string {
  const title = name ?? (isMain ? 'Main address' : null);
  return [title, address ?? 'no address yet'].filter(Boolean).join(': ');
}

/** What a place is called where the address already stands next to it. */
export const placeName = (label: string | null | undefined) => (label && label !== 'Main address' ? label : null);

const plain = (text: string | null) => (text ?? '').trim().toLowerCase();

/**
 * The place a form begins with: the one asked for, or else the one at the address that
 * is already filled in. With nothing to go by it is the only one, if there is just one.
 */
export function startPlace<T extends OwnPlace & { isActive?: boolean }>(places: T[], id: string, address: string): T | null {
  const wanted = places.find((place) => place.id === id);
  if (wanted) return wanted;
  const offered = places.filter(({ isActive }) => isActive !== false);
  if (plain(address)) return offered.find((place) => plain(place.address) === plain(address)) ?? null;
  return offered.length === 1 ? offered[0]! : null;
}

export const ADDRESS_FIELDS = ['addressLine1', 'addressLine2', 'city', 'state', 'postalCode'] as const;
export type PlaceField = 'name' | (typeof ADDRESS_FIELDS)[number] | 'contactName' | 'contactPhone' | 'entryNote';

const tidy = (text: string | null | undefined) => (text ?? '').replaceAll('\r\n', '\n').trim();

/**
 * Turns the form into an API request, or into messages by field. When editing it holds
 * only what changed, and may be empty. The main place's address is not in its form.
 */
export function readPlaceForm(
  submitted: Record<string, string>,
  before?: Place,
): { body: Partial<Record<PlaceField, string>> } | { errors: Record<string, string> } {
  const address = before?.isMain ? [] : ADDRESS_FIELDS;
  if (!before?.isMain && !tidy(submitted.addressLine1)) return { errors: { addressLine1: 'Enter the address' } };
  const body: Partial<Record<PlaceField, string>> = {};
  for (const name of ['name', ...address, 'contactName', 'contactPhone', 'entryNote'] as const) {
    const value = tidy(submitted[name]);
    if (!before || value !== tidy(before[name])) body[name] = value;
  }
  return { body };
}

export const placesPath = (customerId: string) => `/customers/${encodeURIComponent(customerId)}/places`;
