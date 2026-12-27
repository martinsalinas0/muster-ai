import { validationError } from '../../lib/errors.ts';

/** The largest amount the integer columns hold. */
export const MAX_CENTS = 2_147_483_647;

/** Divides two whole numbers, rounding halves up, without losing a cent. */
const divide = (n: number, by: number) => Math.floor((n + by / 2) / by);

/** The price of one line. Quantities have at most two decimals. */
export const lineCents = (quantity: number, unitPriceCents: number) =>
  divide(Math.round(quantity * 100) * unitPriceCents, 100);

export interface Totals {
  subtotalCents: number;
  /** What the discount takes off, before tax. */
  discountCents: number;
  taxCents: number;
  totalCents: number;
}

/** One discount on the whole document: a percentage of the subtotal, or else an amount. */
export interface Discount {
  discountMillipercent: number | null;
  discountCents: number;
}

export const NO_DISCOUNT: Discount = { discountMillipercent: null, discountCents: 0 };

/**
 * The discount comes off first, spread evenly over all lines, so the taxable ones lose their share of it.
 * Tax is then worked out once, on what is left of them. The frontend shows the same sum while typing.
 */
export function totalsOf(
  items: readonly { amountCents: number; taxable: boolean }[],
  taxMillipercent: number,
  discount: Discount = NO_DISCOUNT,
): Totals {
  const sum = (lines: typeof items) => lines.reduce((total, item) => total + item.amountCents, 0);
  const subtotalCents = sum(items);
  const discountCents =
    discount.discountMillipercent === null
      ? discount.discountCents
      : divide(subtotalCents * discount.discountMillipercent, 100_000);
  const taxable = sum(items.filter((item) => item.taxable));
  const taxCents = divide((taxable - shareOf(discountCents, taxable, subtotalCents)) * taxMillipercent, 100_000);
  return { subtotalCents, discountCents, taxCents, totalCents: subtotalCents - discountCents + taxCents };
}

/** `part / whole` of an amount, rounding halves up. The product can be too large for a plain number. */
const shareOf = (cents: number, part: number, whole: number) =>
  whole === 0 ? 0 : Number((2n * BigInt(cents) * BigInt(part) + BigInt(whole)) / (2n * BigInt(whole)));

// Quotes use the same rules.

/** Adds the price of each line. */
export const priced = <T extends { quantity: number; unitPriceCents: number }>(items: readonly T[]) =>
  items.map((item) => ({ ...item, amountCents: lineCents(item.quantity, item.unitPriceCents) }));

/** The discount in a request, or the stored one if the request does not mention it. */
export function chosenDiscount(input: Partial<Discount>, stored: Discount = NO_DISCOUNT): Discount {
  if (input.discountMillipercent != null) return { discountMillipercent: input.discountMillipercent, discountCents: 0 };
  if (input.discountCents !== undefined) return { discountMillipercent: null, discountCents: input.discountCents };
  // Only these two: the stored one is often a whole invoice or quote.
  return { discountMillipercent: stored.discountMillipercent, discountCents: stored.discountCents };
}

export function checkedTotals(items: Parameters<typeof totalsOf>[0], taxMillipercent: number, discount: Discount): Totals {
  const totals = totalsOf(items, taxMillipercent, discount);
  if (totals.subtotalCents > MAX_CENTS || totals.totalCents > MAX_CENTS) {
    throw validationError([{ path: 'items', message: 'The total is too large' }]);
  }
  if (totals.discountCents > totals.subtotalCents) {
    throw validationError([{ path: 'discountCents', message: 'The discount is more than the subtotal' }]);
  }
  return totals;
}

export function checkDeposit(depositCents: number | null, totalCents: number) {
  if (depositCents !== null && depositCents > totalCents) {
    throw validationError([{ path: 'depositCents', message: 'The deposit is more than the total' }]);
  }
}
