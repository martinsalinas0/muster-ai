'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { messageFor } from '@/lib/messages';
import { placeText, placesPath, readPlaceForm, startPlace, type Place } from '@/lib/places';
import { isManager } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';
import { PlaceFields } from './place-fields';
import { Button, FormError, Select, linkClass } from './ui';

interface Props {
  /** Make it part of the key too, so that another customer starts afresh. */
  customerId: string;
  /** The chosen place, or empty. */
  value: string;
  onChange: (place: Place | null) => void;
  /** What choosing no place means. */
  none: string;
  /** Picks a place by itself once they are loaded: `value`, or the one at this address, or the only one. */
  start?: { address: string };
  hint?: string;
  error?: string;
  /** Shows nothing while there is only one to choose from. */
  quiet?: boolean;
  /** What a new place starts with. */
  suggest?: Partial<Place>;
}

/** Chooses one of a customer's places. Those who may not see addresses get nothing, and keep what was chosen. */
export function PlacePicker({ customerId, value, onChange, none, start, hint, error, quiet, suggest }: Props) {
  const { state } = useSession();
  const { data, error: problem, reload } = useLoad<Place[]>(placesPath(customerId), loadAll);
  const [adding, setAdding] = useState(false);
  // Offered at once, while the list loads again.
  const [added, setAdded] = useState<Place | null>(null);
  const settled = useRef(!start);

  useEffect(() => {
    if (!data || settled.current) return;
    settled.current = true;
    const place = startPlace(data, value, start?.address ?? '');
    if (place) onChange(place);
  }, [data, value, start, onChange]);

  const all = data && added && !data.some(({ id }) => id === added.id) ? [...data, added] : (data ?? []);
  const offered = all.filter((place) => place.isActive || place.id === value);
  const keep = <input type="hidden" name="placeId" value={value} />;
  if (problem) {
    return (
      <div>
        {keep}
        <p className="text-red-700">
          {messageFor(problem)}{' '}
          <button type="button" onClick={reload} className={`cursor-pointer ${linkClass}`}>
            Try again
          </button>
        </p>
      </div>
    );
  }
  if (offered.length === 0 || (quiet && offered.length === 1)) return keep;
  return (
    <div>
      <Select
        label="Place"
        name="placeId"
        value={value}
        onChange={(e) => {
          settled.current = true;
          onChange(offered.find((place) => place.id === e.target.value) ?? null);
        }}
        hint={hint}
        error={error}
      >
        <option value="">{none}</option>
        {offered.map((place) => (
          <option key={place.id} value={place.id}>
            {placeText(place)}
            {!place.isActive && ' (off the list)'}
          </option>
        ))}
      </Select>
      {!quiet && state.status === 'user' && isManager(state.user) && (
        <button type="button" onClick={() => setAdding(true)} className={`mt-2 cursor-pointer ${linkClass}`}>
          Add a new place
        </button>
      )}
      {adding && (
        <AddPlace
          customerId={customerId}
          suggest={suggest}
          onClose={() => setAdding(false)}
          onAdded={(place) => {
            setAdding(false);
            settled.current = true;
            setAdded(place);
            reload();
            onChange(place);
          }}
        />
      )}
    </div>
  );
}

interface AddProps {
  customerId: string;
  suggest?: Partial<Place>;
  onAdded: (place: Place) => void;
  onClose: () => void;
}

/** A window over the page. It sits outside the form around it, and keeps its own submit from reaching that. */
function AddPlace({ customerId, suggest, onAdded, onClose }: AddProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const form = useForm(async (values) => {
    const read = readPlaceForm(values);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    onAdded(await api.request<Place>('POST', placesPath(customerId), read.body));
  });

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
        if (!form.pending) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-sm border-t-4 border-brand p-6 text-charcoal backdrop:bg-black/60"
    >
      <h2 id={titleId} className="mb-5 text-3xl">
        Add a place
      </h2>
      <form
        method="post"
        onSubmit={(e) => {
          e.stopPropagation();
          void form.onSubmit(e);
        }}
        className="space-y-5"
      >
        <PlaceFields place={suggest} errors={form.fields} />
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending}>Add place</Button>
          <Button type="button" kind="secondary" disabled={form.pending} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
