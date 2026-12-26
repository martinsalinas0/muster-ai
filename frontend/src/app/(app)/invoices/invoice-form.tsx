'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Detail } from '@/components/detail';
import { TotalRow } from '@/components/invoice-view';
import { PersonPicker } from '@/components/person-picker';
import { Button, Checkbox, Field, FormError, Notice, TextArea, buttonClass, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import {
  dayFromNow,
  lineTotal,
  parseTax,
  previewTotals,
  readInvoiceForm,
  startLines,
  taxText,
  type FullInvoice,
  type Line,
} from '@/lib/invoices';
import { priceText } from '@/lib/job-form';
import { formatMoney, type Job } from '@/lib/jobs';
import type { Person } from '@/lib/people';
import { useForm } from '@/lib/use-form';

const MAX_LINES = 100;
const DAYS_TO_PAY = 30;

/** Creates an invoice, from a job if one is given, or edits the given one. */
export function InvoiceForm({ invoice, job }: { invoice?: FullInvoice; job?: Job }) {
  const router = useRouter();
  const element = useRef<HTMLFormElement>(null);
  const from = invoice ?? job;
  const [customer, setCustomer] = useState<Person | null>(() =>
    from ? { id: from.customerId, name: from.customerName ?? 'Unknown' } : null,
  );
  const [linked, setLinked] = useState(() =>
    job ? { id: job.id, title: job.title } : invoice?.jobId ? { id: invoice.jobId, title: invoice.jobTitle } : null,
  );
  const [lines, setLines] = useState(() => startLines(invoice, job));
  const [tax, setTax] = useState(() => taxText(invoice?.taxMillipercent ?? 0));
  // Stays true while the next page opens, so an invoice is not created twice.
  const [saved, setSaved] = useState(false);
  const sent = invoice?.status === 'sent';

  const form = useForm(async (values) => {
    if (saved) return;
    const read = readInvoiceForm(values, lines);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    const { id } = invoice
      ? await api.request<FullInvoice>('PATCH', `/invoices/${invoice.id}`, read.body)
      : await api.request<FullInvoice>('POST', '/invoices', read.body);
    setSaved(true);
    router.replace(`/invoices/${id}`);
  });

  useEffect(() => {
    if (!form.pending) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form.pending]);

  const change = (key: number, changes: Partial<Line>) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, ...changes } : line)));
  const addLine = () =>
    setLines([...lines, { key: Math.max(-1, ...lines.map((l) => l.key)) + 1, description: '', quantity: '1', unitPrice: '', taxable: true }]);
  const totals = previewTotals(lines, tax);
  const hasTax = parseTax(tax) !== 0;

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-4xl">{invoice ? `Edit invoice #${invoice.number}` : 'New invoice'}</h1>
      <form ref={element} method="post" onSubmit={form.onSubmit} className="space-y-6">
        {sent && <Notice>This invoice was already sent. The customer sees your changes as soon as you save.</Notice>}
        {sent ? (
          <dl>
            <input type="hidden" name="customerId" value={invoice.customerId} />
            <Detail label="Customer">{invoice.customerName}</Detail>
          </dl>
        ) : (
          <PersonPicker
            label="Customer"
            name="customerId"
            path="/customers"
            value={customer}
            onChange={(next) => {
              // A job belongs to one customer.
              if (next?.id !== customer?.id) setLinked(null);
              setCustomer(next);
            }}
            required
            error={form.fields.customerId}
          />
        )}
        {linked && (
          <div>
            <input type="hidden" name="jobId" value={linked.id} />
            <p className="break-words">
              For the job <strong>{linked.title}</strong>.{' '}
              <button type="button" onClick={() => setLinked(null)} className={`cursor-pointer ${linkClass}`}>
                Remove job
              </button>
            </p>
            {form.fields.jobId && <p className="font-medium text-red-700">This job no longer exists. Remove it.</p>}
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Invoice date"
            name="issuedOn"
            type="date"
            required
            max="9999-12-31"
            defaultValue={invoice?.issuedOn ?? dayFromNow()}
            error={form.fields.issuedOn}
          />
          <Field
            label="Due date"
            name="dueOn"
            type="date"
            required
            max="9999-12-31"
            defaultValue={invoice?.dueOn ?? dayFromNow(DAYS_TO_PAY)}
            error={form.fields.dueOn}
          />
        </div>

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
                    error={form.fields[`items.${i}.description`]}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Field
                      label="Quantity"
                      name={`items.${i}.quantity`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={line.quantity}
                      onChange={(e) => change(line.key, { quantity: e.target.value })}
                      error={form.fields[`items.${i}.quantity`]}
                    />
                    <Field
                      label="Price each"
                      name={`items.${i}.unitPriceCents`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={line.unitPrice}
                      onChange={(e) => change(line.key, { unitPrice: e.target.value })}
                      error={form.fields[`items.${i}.unitPriceCents`]}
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
                  <div className="flex items-center justify-between gap-3">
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
                    <span className="font-semibold tabular-nums">{total === null ? '' : formatMoney(total)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          {form.fields.items && <p className="mt-2 font-medium text-red-700">{form.fields.items}</p>}
          {lines.length < MAX_LINES && (
            <div className="mt-4">
              <Button type="button" kind="secondary" inline onClick={addLine}>
                Add line
              </Button>
            </div>
          )}
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Tax rate in percent"
            name="taxMillipercent"
            inputMode="decimal"
            autoComplete="off"
            value={tax}
            onChange={(e) => setTax(e.target.value)}
            hint="Use 0 for no tax. With a rate, you can choose which lines are taxed."
            error={form.fields.taxMillipercent}
          />
          <dl className="space-y-1 self-end text-lg">
            <TotalRow label="Subtotal" cents={totals.subtotalCents} />
            <TotalRow label="Tax" cents={totals.taxCents} />
            <TotalRow label="Total" cents={totals.totalCents} strong />
          </dl>
        </div>
        <Field
          label="Deposit to ask for"
          name="depositCents"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={priceText(invoice?.depositCents ?? null)}
          hint="In dollars, before the work starts. Leave empty for none."
          error={form.fields.depositCents}
        />
        <TextArea
          label="Message to the customer"
          name="message"
          rows={3}
          maxLength={2000}
          defaultValue={invoice?.message ?? ''}
          hint="Shown on the invoice, for example how to pay."
          error={form.fields.message}
        />
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{invoice ? 'Save changes' : 'Save draft'}</Button>
          <Link
            href={invoice ? `/invoices/${invoice.id}` : job ? `/jobs/${job.id}` : '/invoices'}
            className={buttonClass('secondary')}
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
