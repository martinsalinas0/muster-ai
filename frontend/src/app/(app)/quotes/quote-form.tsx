'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChargesFields } from '@/components/charges-fields';
import { Detail } from '@/components/detail';
import { PersonPicker } from '@/components/person-picker';
import { PlacePicker } from '@/components/place-picker';
import { Button, Field, FormError, Notice, buttonClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { dayFromNow, startDiscount, startLines, taxText } from '@/lib/invoices';
import { addressOf, type Person } from '@/lib/people';
import { readQuoteForm, type FullQuote } from '@/lib/quotes';
import { useForm } from '@/lib/use-form';
import { customerOf, newPlaceFrom, quoteFrom, type WorkRequest } from '@/lib/work-requests';

const DAYS_VALID = 30;

interface Props {
  quote?: FullQuote;
  request?: WorkRequest;
  /** Who a new quote is for, when it was started from their page. */
  startCustomer?: Person;
}

/** Creates a quote, perhaps from a work request, or edits the given one. */
export function QuoteForm({ quote, request, startCustomer }: Props) {
  const router = useRouter();
  const element = useRef<HTMLFormElement>(null);
  const [customer, setCustomer] = useState<Person | null>(() =>
    quote ? { id: quote.customerId, name: quote.customerName } : request ? customerOf(request) : (startCustomer ?? null),
  );
  const [placeId, setPlaceId] = useState(quote?.placeId ?? request?.placeId ?? '');
  const [asked] = useState(() => request && quoteFrom(request));
  const [lines, setLines] = useState(() =>
    startLines(quote).map((line) => (asked ? { ...line, description: asked.line } : line)),
  );
  const [tax, setTax] = useState(() => taxText(quote?.taxMillipercent ?? 0));
  const [discount, setDiscount] = useState(() => startDiscount(quote));
  // Stays true while the next page opens, so a quote is not created twice.
  const [saved, setSaved] = useState(false);
  const sent = quote?.status === 'sent';

  const form = useForm(async (values) => {
    if (saved) return;
    const read = readQuoteForm(values, lines);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    const { id } = quote
      ? await api.request<FullQuote>('PATCH', `/quotes/${quote.id}`, read.body)
      : await api.request<FullQuote>('POST', '/quotes', {
          ...read.body,
          ...(request && { workRequestId: request.id }),
        });
    setSaved(true);
    router.replace(`/quotes/${id}`);
  });

  useEffect(() => {
    if (!form.pending) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form.pending]);

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-4xl">{quote ? `Edit quote #${quote.number}` : 'New quote'}</h1>
      <form ref={element} method="post" onSubmit={form.onSubmit} className="space-y-6">
        {sent && <Notice>This quote was already sent. The customer sees your changes as soon as you save.</Notice>}
        {quote?.status === 'declined' && (
          <Notice>Saving makes this quote a draft again. Send it when it is ready.</Notice>
        )}
        {sent ? (
          <dl>
            <input type="hidden" name="customerId" value={quote.customerId} />
            <Detail label="Customer">{quote.customerName}</Detail>
          </dl>
        ) : (
          <PersonPicker
            label="Customer"
            name="customerId"
            path="/customers"
            value={customer}
            onChange={(next) => {
              setCustomer(next);
              if (next?.id !== customer?.id) setPlaceId('');
            }}
            required
            error={form.fields.customerId}
          />
        )}
        {customer && (
          <PlacePicker
            key={customer.id}
            customerId={customer.id}
            value={placeId}
            onChange={(place) => setPlaceId(place?.id ?? '')}
            start={customer.id === quote?.customerId ? undefined : { address: request ? addressOf({ ...request, id: '' }) : '' }}
            suggest={request && newPlaceFrom(request)}
            none="Not chosen"
            hint="Where the work is. An accepted quote becomes a job there, or at the main address if you choose none."
            error={form.fields.placeId}
          />
        )}
        <Field
          label="Title"
          name="title"
          maxLength={200}
          autoComplete="off"
          defaultValue={quote?.title ?? asked?.title}
          hint="For example: Replace water heater. An accepted quote becomes a job with this title, and its lines as the description. Contractors on the job see both, but never the prices."
          error={form.fields.title}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Quote date"
            name="issuedOn"
            type="date"
            required
            max="9999-12-31"
            defaultValue={quote?.issuedOn ?? dayFromNow()}
            error={form.fields.issuedOn}
          />
          <Field
            label="Valid until"
            name="expiresOn"
            type="date"
            required
            max="9999-12-31"
            defaultValue={quote?.expiresOn ?? dayFromNow(DAYS_VALID)}
            error={form.fields.expiresOn}
          />
        </div>
        <ChargesFields
          {...{ lines, setLines, tax, setTax, discount, setDiscount }}
          depositCents={quote?.depositCents ?? null}
          message={quote?.message ?? null}
          messageHint="Shown on the quote, for example what is not included."
          errors={form.fields}
        />
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{quote ? 'Save changes' : 'Save draft'}</Button>
          <Link
            href={quote ? `/quotes/${quote.id}` : request ? `/requests/${request.id}` : startCustomer ? `/customers/${startCustomer.id}` : '/quotes'}
            className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
