'use client';

import { useRef, useState } from 'react';
import { Confirm } from '@/components/confirm';
import { Button, Field, FormError, Select, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { dayFromNow, formatDate, paymentMethodNames, paymentText, readPaymentForm, type FullInvoice, type Payment } from '@/lib/invoices';
import { priceText } from '@/lib/job-form';
import { formatMoney } from '@/lib/jobs';
import { useForm } from '@/lib/use-form';

interface FormProps {
  invoice: FullInvoice;
  onSaved: (invoice: FullInvoice) => void;
  onCancel: () => void;
}

/** Records money the company already received. Nothing is charged. */
export function PaymentForm({ invoice, onSaved, onCancel }: FormProps) {
  const owed = invoice.totalCents - invoice.paidCents;
  const form = useForm(async (values) => {
    const read = readPaymentForm(values, owed);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    onSaved(await api.request<FullInvoice>('POST', `/invoices/${invoice.id}/payments`, read.body));
  });
  return (
    <form method="post" onSubmit={form.onSubmit} className="max-w-xl space-y-4 border-l-4 border-stone-300 pl-4">
      <p>This only keeps a record. It does not charge the customer.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Amount in dollars"
          name="amountCents"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          defaultValue={priceText(owed)}
          hint={`${formatMoney(owed)} is still owed.`}
          error={form.fields.amountCents}
        />
        <Field
          label="Received on"
          name="receivedOn"
          type="date"
          required
          max={dayFromNow()}
          defaultValue={dayFromNow()}
          error={form.fields.receivedOn}
        />
        <Select label="How it was paid" name="method" required defaultValue="" error={form.fields.method}>
          <option value="" disabled>
            Choose one
          </option>
          {Object.entries(paymentMethodNames).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
        <Field
          label="Check or receipt number"
          name="reference"
          maxLength={100}
          autoComplete="off"
          hint="Optional. The customer sees it. Never enter a card number."
          error={form.fields.reference}
        />
      </div>
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          Save payment
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The payments so far, where owners and admins can take back a mistake. */
export function Payments({ invoice, onChanged }: { invoice: FullInvoice; onChanged: (invoice: FullInvoice) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [removing, setRemoving] = useState<Payment | null>(null);
  if (invoice.payments.length === 0) return null;
  return (
    <section aria-labelledby="payments" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6 print:hidden">
      <h2 ref={heading} id="payments" tabIndex={-1} className="text-2xl outline-none">
        Payments
      </h2>
      <ul className="mt-3 border-t border-stone-300">
        {invoice.payments.map((payment) => (
          <li key={payment.id} className="space-y-3 border-b border-stone-300 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
              <span>
                <strong className="tabular-nums">{formatMoney(payment.amountCents)}</strong> on {formatDate(payment.receivedOn)}
                {paymentText(payment) && <span className="block break-words text-stone-600">{paymentText(payment)}</span>}
              </span>
              <button
                type="button"
                onClick={() => setRemoving(payment)}
                aria-label={`Remove payment of ${formatMoney(payment.amountCents)}`}
                className={`cursor-pointer ${linkClass}`}
              >
                Remove
              </button>
            </div>
            {removing?.id === payment.id && (
              <Confirm
                question={`Remove this payment of ${formatMoney(payment.amountCents)}?`}
                consequence="The amount counts as owed again. You can record it again later."
                confirm="Remove payment"
                cancel="Keep payment"
                onCancel={() => setRemoving(null)}
                action={async () => {
                  onChanged(await api.request<FullInvoice>('DELETE', `/invoices/${invoice.id}/payments/${payment.id}`));
                  setRemoving(null);
                  heading.current?.focus();
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
