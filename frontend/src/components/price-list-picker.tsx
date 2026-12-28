'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, api } from '@/lib/api';
import type { Line } from '@/lib/invoices';
import { formatMoney, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { toPriceListBody, type PriceListItem } from '@/lib/price-list';
import { useLoad } from '@/lib/use-load';
import { filterClass } from './list';
import { Button, linkClass } from './ui';

interface PickerProps {
  onPick: (item: PriceListItem) => void;
  onClose: () => void;
  /** Leave out to offer both services and parts. */
  kind?: PriceListItem['kind'];
}

/** What to call the things to pick from. */
const offered = { service: 'services', part: 'parts', all: 'services and parts' };

/** A window to pick a service or part. It sits outside the form it is opened from. */
export function PriceListPicker({ onPick, onClose, kind }: PickerProps) {
  const things = offered[kind ?? 'all'];
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const query = new URLSearchParams({ isActive: 'true', pageSize: '50', ...(kind && { kind }), ...(search && { search }) });
  const { data, error, loading } = useLoad<Page<PriceListItem>>(`/price-list?${query}`);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  // Closing before it is removed gives the focus back to the page.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-sm border-t-4 border-brand p-6 text-charcoal backdrop:bg-black/60"
    >
      <h2 id={titleId} className="mb-4 text-3xl">
        Add from price list
      </h2>
      <input
        type="search"
        aria-label={`Search ${things}`}
        placeholder={`Search ${things}`}
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={`w-full ${filterClass}`}
      />
      <div aria-busy={loading} className="mt-3 h-[45dvh] overflow-y-auto border-y border-stone-300">
        {data && (
          <ul aria-label={`Matching ${things}`}>
            {data.items.map((item) => (
              <li key={item.id} className="border-b border-stone-300 last:border-0">
                <button
                  type="button"
                  onClick={() => onPick(item)}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-2 py-3 text-left hover:bg-orange-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-orange-700"
                >
                  <span className="min-w-0 break-words">
                    <span className="block font-semibold">{item.name}</span>
                    <span className="text-sm text-stone-600">{item.kind === 'part' ? 'Part' : 'Service'}</span>
                  </span>
                  <span className="tabular-nums">{formatMoney(item.unitPriceCents)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p role="status" className="px-2 text-stone-600 [&:not(:empty)]:py-3">
          {error
            ? messageFor(error)
            : !data
              ? 'Loading...'
              : data.items.length === 0
                ? search
                  ? 'Nothing matches.'
                  : `There are no ${things} on the price list. Add them under Price list in the menu.`
                : data.pagination.totalPages > 1
                  ? 'Search to see others.'
                  : null}
        </p>
      </div>
      <div className="mt-4">
        <Button type="button" kind="secondary" inline onClick={onClose}>
          Cancel
        </Button>
      </div>
    </dialog>,
    document.body,
  );
}

/** Puts a typed line on the price list, to use it again later. */
export function SaveToList({ line }: { line: Line }) {
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [answer, setAnswer] = useState<{ name: string; text: string } | null>(null);
  const body = toPriceListBody(line);

  if (!body) return null;
  if (answer?.name === body.name) {
    return (
      <span role="status" className="text-stone-600">
        {answer.text}
      </span>
    );
  }

  async function save(kind: PriceListItem['kind']) {
    if (!body || saving) return;
    setSaving(true);
    try {
      await api.request('POST', '/price-list', { kind, ...body });
      setAnswer({ name: body.name, text: `Saved to ${kind === 'part' ? 'parts' : 'services'}` });
    } catch (err) {
      const known = err instanceof ApiError && err.code === 'CONFLICT';
      setAnswer({ name: body.name, text: known ? 'Already on the price list' : messageFor(err) });
    } finally {
      setSaving(false);
      setAsking(false);
    }
  }

  const button = `cursor-pointer ${linkClass}`;
  if (!asking) {
    return (
      <button type="button" className={button} onClick={() => setAsking(true)}>
        Save to price list
      </button>
    );
  }
  return (
    <span className="flex flex-wrap gap-x-4">
      Save as
      <button type="button" className={button} disabled={saving} onClick={() => save('service')}>
        a service
      </button>
      <button type="button" className={button} disabled={saving} onClick={() => save('part')}>
        a part
      </button>
      <button type="button" className={button} disabled={saving} onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
