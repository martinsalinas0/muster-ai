'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChargesFields } from '@/components/charges-fields';
import { Detail } from '@/components/detail';
import { PersonPicker } from '@/components/person-picker';
import { Button, Field, FormError, Notice, buttonClass, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { dayFromNow, readInvoiceForm, startDiscount, startLines, taxText, type FullInvoice } from '@/lib/invoices';
import type { Job } from '@/lib/jobs';
import type { Person } from '@/lib/people';
import type { FullQuote } from '@/lib/quotes';
import { useForm } from '@/lib/use-form';

const DAYS_TO_PAY = 30;

/** Creates an invoice, from a job or an accepted quote if one is given, or edits the given one. */
export function InvoiceForm({ invoice, job, quote }: { invoice?: FullInvoice; job?: Job; quote?: FullQuote }) {
  const router = useRouter();
  const element = useRef<HTMLFormElement>(null);
  const from = invoice ?? quote;
  const start = from ?? job;
  const [customer, setCustomer] = useState<Person | null>(() =>
    start ? { id: start.customerId, name: start.customerName ?? 'Unknown' } : null,
  );
  const [linked, setLinked] = useState(() =>
    job ? { id: job.id, title: job.title } : from?.jobId ? { id: from.jobId, title: from.jobTitle } : null,
  );
  const [lines, setLines] = useState(() => startLines(from, job));
  const [tax, setTax] = useState(() => taxText(from?.taxMillipercent ?? 0));
  const [discount, setDiscount] = useState(() => startDiscount(from));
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

        <ChargesFields
          {...{ lines, setLines, tax, setTax, discount, setDiscount }}
          depositCents={from?.depositCents ?? null}
          message={invoice?.message ?? null}
          messageHint="Shown on the invoice, for example how to pay."
          errors={form.fields}
        />
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{invoice ? 'Save changes' : 'Save draft'}</Button>
          <Link
            href={invoice ? `/invoices/${invoice.id}` : quote ? `/quotes/${quote.id}` : job ? `/jobs/${job.id}` : '/invoices'}
            className={buttonClass('secondary')}
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
