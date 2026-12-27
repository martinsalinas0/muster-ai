'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { Pager, SearchButton, filterClass } from '@/components/list';
import { Button, Checkbox, Field, FormError, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { priceText } from '@/lib/job-form';
import { formatMoney, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import {
  PRICE_LISTS,
  pricesHref,
  pricesPath,
  readPriceFilters,
  readPriceForm,
  type PriceList,
  type PriceListItem,
} from '@/lib/price-list';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

const textButton = `cursor-pointer ${linkClass}`;

/** The services or the parts a company sells, with their usual prices. */
export function PriceListPage({ list }: { list: PriceList }) {
  const router = useRouter();
  const { title, one, kind } = PRICE_LISTS[list];
  const filters = readPriceFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<PriceListItem>>(pricesPath(list, filters));
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState('');

  function changed(done: string) {
    setMessage(done);
    reload();
  }

  function onFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '');
    router.push(pricesHref(list, readPriceFilters({ get: read })));
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">{title}</h1>
      <p className="mt-2 text-stone-600">
        Pick these when you write a quote or an invoice. A new price here does not change ones already made.
      </p>
      <div className="mt-5 rounded-sm border-2 border-stone-300 p-4">
        <h2 className="mb-3 text-2xl">Add a {one}</h2>
        <ItemForm
          // A new form each time, so it starts empty.
          key={added}
          submitLabel={`Add ${one}`}
          onSubmit={async (body) => {
            await api.request('POST', '/price-list', { kind, ...body });
            setAdded((n) => n + 1);
            changed(`${body.name} added`);
          }}
        />
      </div>
      <form
        // Starts over when the address changes, for example on Back.
        key={`${filters.removed} ${filters.search}`}
        role="search"
        onSubmit={onFilter}
        className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto]"
      >
        <input
          type="search"
          name="search"
          aria-label="Search by name"
          placeholder="Name"
          maxLength={200}
          defaultValue={filters.search}
          className={filterClass}
        />
        <select
          name="removed"
          aria-label="On the list or taken off"
          defaultValue={String(filters.removed)}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className={filterClass}
        >
          <option value="false">On the list</option>
          <option value="true">Taken off</option>
        </select>
        <SearchButton />
      </form>
      <p role="status" className="mt-4 min-h-6 text-stone-600">
        {message}
      </p>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p className="mt-4 text-lg text-stone-600">
          {filters.search ? 'Nothing matches.' : filters.removed ? 'Nothing was taken off.' : `No ${list} yet.`}
        </p>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <ul aria-label={title} className="mt-2 border-t-2 border-stone-200">
            {data.items.map((item) => (
              <Item key={item.id} item={item} onChanged={changed} />
            ))}
          </ul>
          <Pager data={data} href={(page) => pricesHref(list, { ...filters, page })} />
        </div>
      )}
    </div>
  );
}

function Item({ item, onChanged }: { item: PriceListItem; onChanged: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/price-list/${item.id}`;

  async function setActive(isActive: boolean) {
    setSaving(true);
    setError(null);
    try {
      await api.request('PATCH', path, { isActive });
      onChanged(isActive ? `${item.name} is back on the list` : `${item.name} taken off the list`);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="border-b border-stone-300 py-4">
      {editing ? (
        <ItemForm
          item={item}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            await api.request('PATCH', path, body);
            setEditing(false);
            onChanged(`${body.name} saved`);
          }}
        />
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <span className="min-w-0 flex-1 basis-60 text-lg font-semibold break-words">{item.name}</span>
          <span className="text-lg tabular-nums">
            {formatMoney(item.unitPriceCents)}
            {!item.taxable && <span className="ml-2 text-sm text-stone-600">no tax</span>}
          </span>
          <span className="flex gap-5">
            {item.isActive && (
              <button type="button" aria-label={`Edit ${item.name}`} className={textButton} onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
            <button
              type="button"
              aria-label={`${item.isActive ? 'Take off' : 'Put back'} ${item.name}`}
              disabled={saving}
              className={textButton}
              onClick={() => setActive(!item.isActive)}
            >
              {item.isActive ? 'Take off' : 'Put back'}
            </button>
          </span>
        </div>
      )}
      <FormError>{error}</FormError>
    </li>
  );
}

interface FormProps {
  item?: PriceListItem;
  submitLabel: string;
  onSubmit: (body: { name: string; unitPriceCents: number; taxable: boolean }) => Promise<void>;
  onCancel?: () => void;
}

function ItemForm({ item, submitLabel, onSubmit, onCancel }: FormProps) {
  const element = useRef<HTMLFormElement>(null);
  const form = useForm(async (values) => {
    const read = readPriceForm(values);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await onSubmit(read.body);
  });

  useEffect(() => {
    if (item) element.current?.querySelector('input')?.focus();
  }, [item]);

  return (
    <form ref={element} method="post" onSubmit={form.onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <Field
          label="Name"
          name="name"
          maxLength={200}
          required
          autoComplete="off"
          defaultValue={item?.name}
          error={form.fields.name}
        />
        <Field
          label="Price each"
          name="unitPriceCents"
          inputMode="decimal"
          required
          autoComplete="off"
          defaultValue={item ? priceText(item.unitPriceCents) : ''}
          error={form.fields.unitPriceCents}
        />
      </div>
      <Checkbox label="Tax this when an invoice has tax" name="taxable" defaultChecked={item?.taxable ?? true} />
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
