import { taxText, type Invoice, type InvoiceItem } from '@/lib/invoices';
import { formatMoney } from '@/lib/jobs';

const columns =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_8rem] print:grid-cols-[minmax(0,1fr)_5rem_7rem_8rem]';

/** The lines of an invoice or quote, on screen and on paper. */
export function LineTable({ items, taxMillipercent }: { items: readonly InvoiceItem[]; taxMillipercent: number }) {
  const mixedTax = taxMillipercent > 0 && items.some((item) => !item.taxable);
  return (
    <>
      <div aria-hidden className={`mt-8 border-b-2 border-charcoal pb-2 font-semibold ${columns}`}>
        <span>Description</span>
        <span className="hidden text-right sm:block print:block">Quantity</span>
        <span className="hidden text-right sm:block print:block">Price each</span>
        <span className="text-right">Amount</span>
      </div>
      <ul>
        {items.map((item, i) => (
          <li key={i} className={`border-b border-stone-300 py-3 ${columns}`}>
            <span className="min-w-0 break-words">
              {item.description}
              {mixedTax && !item.taxable && <span className="block text-stone-600">Not taxed</span>}
              <span className="block text-stone-600 sm:hidden print:hidden">
                {item.quantity} at {formatMoney(item.unitPriceCents)}
              </span>
            </span>
            <span className="hidden text-right tabular-nums sm:block print:block">{item.quantity}</span>
            <span className="hidden text-right tabular-nums sm:block print:block">{formatMoney(item.unitPriceCents)}</span>
            <span className="text-right font-semibold tabular-nums">{formatMoney(item.amountCents)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

type Charges = Pick<Invoice, 'subtotalCents' | 'discountMillipercent' | 'discountCents' | 'taxMillipercent' | 'taxCents'>;

/** How the lines become the total. Nothing without a discount or tax. */
export function BeforeTotal({ charges }: { charges: Charges }) {
  const { subtotalCents, discountMillipercent, discountCents, taxMillipercent, taxCents } = charges;
  if (discountCents === 0 && taxCents === 0) return null;
  return (
    <>
      <TotalRow label="Subtotal" cents={subtotalCents} />
      {discountCents > 0 && (
        <TotalRow label={discountMillipercent ? `Discount (${taxText(discountMillipercent)}%)` : 'Discount'} cents={-discountCents} />
      )}
      {taxCents > 0 && <TotalRow label={`Tax (${taxText(taxMillipercent)}%)`} cents={taxCents} />}
    </>
  );
}

export function TotalRow({ label, note, cents, strong }: { label: string; note?: string; cents: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? 'border-t-2 border-charcoal pt-1 text-xl font-bold' : ''}`}>
      <dt className="min-w-0 break-words">
        {label}
        {note && <span className="block text-base text-stone-600">{note}</span>}
      </dt>
      <dd className="tabular-nums">{formatMoney(cents)}</dd>
    </div>
  );
}
