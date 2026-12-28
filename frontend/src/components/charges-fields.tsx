import { useState } from 'react';
import { lineTotal, parseTax, previewTotals, type Line, type TypedDiscount } from '@/lib/invoices';
import { priceText } from '@/lib/job-form';
import { formatMoney } from '@/lib/jobs';
import { addFromList, nextKey } from '@/lib/price-list';
import { PriceListPicker, SaveToList } from './price-list-picker';
import { TotalRow } from './line-table';
import { Button, Checkbox, Field, Select, TextArea, linkClass } from './ui';

const MAX_LINES = 100;

interface Props {
  lines: Line[];
  setLines: (lines: Line[]) => void;
  tax: string;
  setTax: (tax: string) => void;
  discount: TypedDiscount;
  setDiscount: (discount: TypedDiscount) => void;
  /** What the deposit and message fields start with. */
  depositCents: number | null;
  message: string | null;
  messageHint: string;
  errors: Record<string, string>;
}

/** The lines, discount, tax, deposit, and message of an invoice or quote. `readCharges` reads them. */
export function ChargesFields(props: Props) {
  const { lines, setLines, tax, setTax, discount, setDiscount, depositCents, message, messageHint, errors } = props;
  const change = (key: number, changes: Partial<Line>) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, ...changes } : line)));
  const [choosing, setChoosing] = useState(false);
  const addLine = () =>
    setLines([...lines, { key: nextKey(lines), description: '', quantity: '1', unitPrice: '', taxable: true }]);
  const totals = previewTotals(lines, tax, discount);
  const hasTax = parseTax(tax) !== 0;

  return (
    <>
      <fieldset>
        <legend className="font-display text-2xl font-bold">Lines</legend>
        <ul className="mt-3 space-y-4">
          {lines.map((line, i) => {
            const total = lineTotal(line);
            return (
              <li key={line.key} className="space-y-3 rounded-sm border-2 border-stone-300 p-4">
                <Field
                  label="Description"
                  name={`items.${i}.description`}
                  maxLength={500}
                  autoComplete="off"
                  value={line.description}
                  onChange={(e) => change(line.key, { description: e.target.value })}
                  error={errors[`items.${i}.description`]}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label="Quantity"
                    name={`items.${i}.quantity`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={line.quantity}
                    onChange={(e) => change(line.key, { quantity: e.target.value })}
                    error={errors[`items.${i}.quantity`]}
                  />
                  <Field
                    label="Price each"
                    name={`items.${i}.unitPriceCents`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={line.unitPrice}
                    onChange={(e) => change(line.key, { unitPrice: e.target.value })}
                    error={errors[`items.${i}.unitPriceCents`]}
                  />
                </div>
                {hasTax && (
                  <Checkbox
                    label="Tax this line"
                    name={`items.${i}.taxable`}
                    checked={line.taxable}
                    onChange={(e) => change(line.key, { taxable: e.target.checked })}
                  />
                )}
                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
                  {lines.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Remove line ${i + 1}`}
                      onClick={() => setLines(lines.filter((l) => l.key !== line.key))}
                      className={`cursor-pointer ${linkClass}`}
                    >
                      Remove
                    </button>
                  ) : (
                    <span />
                  )}
                  <SaveToList line={line} />
                  <span className="font-semibold tabular-nums">{total === null ? '' : formatMoney(total)}</span>
                </div>
              </li>
            );
          })}
        </ul>
        {errors.items && <p className="mt-2 font-medium text-red-700">{errors.items}</p>}
        {lines.length < MAX_LINES && (
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" kind="secondary" inline onClick={() => setChoosing(true)}>
              Add from price list
            </Button>
            <Button type="button" kind="secondary" inline onClick={addLine}>
              Add empty line
            </Button>
          </div>
        )}
      </fieldset>
      {choosing && (
        <PriceListPicker
          onClose={() => setChoosing(false)}
          onPick={(item) => {
            setLines(addFromList(lines, item));
            setChoosing(false);
          }}
        />
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Select
          label="Kind of discount"
          value={discount.kind}
          onChange={(e) => setDiscount({ kind: e.target.value === 'amount' ? 'amount' : 'percent', text: '' })}
        >
          <option value="percent">Percentage</option>
          <option value="amount">Amount in dollars</option>
        </Select>
        <Field
          label={discount.kind === 'percent' ? 'Discount in percent' : 'Discount in dollars'}
          name={discount.kind === 'percent' ? 'discountMillipercent' : 'discountCents'}
          inputMode="decimal"
          autoComplete="off"
          value={discount.text}
          onChange={(e) => setDiscount({ ...discount, text: e.target.value })}
          hint="Taken off everything, before tax. Leave empty for none."
          error={errors.discountMillipercent ?? errors.discountCents}
        />
        <Field
          label="Tax rate in percent"
          name="taxMillipercent"
          inputMode="decimal"
          autoComplete="off"
          value={tax}
          onChange={(e) => setTax(e.target.value)}
          hint="Use 0 for no tax. With a rate, you can choose which lines are taxed."
          error={errors.taxMillipercent}
        />
        <dl className="space-y-1 self-end text-lg">
          <TotalRow label="Subtotal" cents={totals.subtotalCents} />
          {totals.discountCents > 0 && <TotalRow label="Discount" cents={-totals.discountCents} />}
          <TotalRow label="Tax" cents={totals.taxCents} />
          <TotalRow label="Total" cents={totals.totalCents} strong />
        </dl>
      </div>
      <Field
        label="Deposit to ask for"
        name="depositCents"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={priceText(depositCents)}
        hint="In dollars, before the work starts. Leave empty for none."
        error={errors.depositCents}
      />
      <TextArea
        label="Message to the customer"
        name="message"
        rows={3}
        maxLength={2000}
        defaultValue={message ?? ''}
        hint={messageHint}
        error={errors.message}
      />
    </>
  );
}
