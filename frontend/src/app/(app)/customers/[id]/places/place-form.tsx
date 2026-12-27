'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PlaceFields } from '@/components/place-fields';
import { Button, FormError, buttonClass, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { placesPath, readPlaceForm, type Place } from '@/lib/places';
import { useForm } from '@/lib/use-form';
import { WithPlace } from './with-place';

export function EditPlace({ customerId, placeId }: { customerId: string; placeId: string }) {
  return (
    <WithPlace customerId={customerId} placeId={placeId}>
      {(place) => <PlaceForm customerId={customerId} place={place} />}
    </WithPlace>
  );
}

export function PlaceForm({ customerId, place }: { customerId: string; place?: Place }) {
  const router = useRouter();
  // Stays true while the next page opens, so a place is not added twice.
  const [saved, setSaved] = useState(false);
  const path = placesPath(customerId);
  const form = useForm(async (values) => {
    if (saved) return;
    const read = readPlaceForm(values, place);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    let id = place?.id;
    if (!place) id = (await api.request<Place>('POST', path, read.body)).id;
    else if (Object.keys(read.body).length > 0) await api.request('PATCH', `${path}/${place.id}`, read.body);
    setSaved(true);
    router.replace(`${path}/${id}`);
  });

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-4xl">{place ? 'Edit place' : 'New place'}</h1>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        {place?.isMain && (
          <p className="text-lg">
            This is the customer&apos;s main address.{' '}
            <Link href={`/customers/${place.customerId}/edit`} className={linkClass}>
              Change the address on the customer
            </Link>
          </p>
        )}
        <PlaceFields place={place} errors={form.fields} />
        {place && !place.isMain && (
          <p className="text-stone-600">Jobs here that are not finished get the new address too, unless someone typed a different one.</p>
        )}
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{place ? 'Save changes' : 'Add place'}</Button>
          <Link href={place ? `${path}/${place.id}` : `/customers/${customerId}`} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
