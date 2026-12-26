/** The largest amount the integer columns hold. */
export const MAX_CENTS = 2_147_483_647;

/** Divides two whole numbers, rounding halves up, without losing a cent. */
const divide = (n: number, by: number) => Math.floor((n + by / 2) / by);

/** The price of one line. Quantities have at most two decimals. */
export const lineCents = (quantity: number, unitPriceCents: number) =>
  divide(Math.round(quantity * 100) * unitPriceCents, 100);

export interface Totals {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

/** Tax is worked out once, on the taxable lines together. The frontend shows the same sum while typing. */
export function totalsOf(items: readonly { amountCents: number; taxable: boolean }[], taxMillipercent: number): Totals {
  const sum = (lines: typeof items) => lines.reduce((total, item) => total + item.amountCents, 0);
  const subtotalCents = sum(items);
  const taxCents = divide(sum(items.filter((item) => item.taxable)) * taxMillipercent, 100_000);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}
