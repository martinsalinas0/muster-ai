'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Address } from '@/components/address';
import { Confirm } from '@/components/confirm';
import { Detail } from '@/components/detail';
import { UserOnly, isManager } from '@/components/gate';
import { OffTheList } from '@/components/off-the-list';
import { PlaceContact } from '@/components/place-details';
import { Button, FormError, buttonClass, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import type { Job } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { placesPath, type Place } from '@/lib/places';
import { CustomerEquipment } from '../../../../[kind]/[id]/customer-equipment';
import { JobRows, WorkList } from '../../../../[kind]/[id]/customer-work';
import { WithPlace } from '../with-place';

export function PlacePage({ customerId, placeId }: { customerId: string; placeId: string }) {
  return (
    <WithPlace customerId={customerId} placeId={placeId}>
      {(place) => <Details loaded={place} />}
    </WithPlace>
  );
}

function Details({ loaded }: { loaded: Place }) {
  const [place, setPlace] = useState(loaded);
  const query = `customer=${place.customerId}&place=${place.id}`;
  return (
    <>
      <p className="mb-5">
        <Link href={`/customers/${place.customerId}`} className={linkClass}>
          Back to the customer
        </Link>
      </p>
      {!place.isActive && <OffTheList />}
      <h1 className="mt-2 text-4xl break-words">{place.label}</h1>
      <UserOnly>{({ user }) => isManager(user) && <Actions place={place} onChanged={setPlace} />}</UserOnly>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
        <Detail label={place.isMain ? 'Main address' : 'Address'}>
          <Address address={place.address} />
        </Detail>
        <PlaceContact place={place} />
      </dl>
      <WorkList<Job>
        what="jobs"
        title="Jobs here"
        path={`/jobs?placeId=${place.id}`}
        add={place.isActive ? { label: 'New job', href: `/jobs/new?${query}` } : undefined}
      >
        {(jobs) => <JobRows jobs={jobs} />}
      </WorkList>
      <CustomerEquipment customerId={place.customerId} placeId={place.id} />
    </>
  );
}

function Actions({ place, onChanged }: { place: Place; onChanged: (place: Place) => void }) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `${placesPath(place.customerId)}/${place.id}`;

  async function setActive(isActive: boolean) {
    onChanged(await api.request<Place>('PATCH', path, { isActive }));
    setAsking(false);
  }

  async function putBack() {
    setPending(true);
    setError(null);
    try {
      await setActive(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap gap-3">
        <Link href={`${path}/edit`} className={buttonClass('secondary')}>
          Edit
        </Link>
        {!place.isActive && (
          <Button kind="secondary" inline pending={pending} onClick={putBack}>
            Put back on the list
          </Button>
        )}
        {place.isActive && !place.isMain && !asking && (
          <Button kind="secondary" inline onClick={() => setAsking(true)}>
            Take off the list
          </Button>
        )}
      </div>
      <FormError>{error}</FormError>
      {asking && (
        <Confirm
          question={`Take ${place.label} off the list?`}
          consequence="It can no longer be picked for new work. Its jobs and equipment stay, and you can put it back."
          confirm="Take off the list"
          cancel="Cancel"
          onCancel={() => setAsking(false)}
          action={() => setActive(false)}
        />
      )}
    </div>
  );
}
