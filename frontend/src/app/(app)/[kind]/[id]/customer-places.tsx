'use client';

import Link from 'next/link';
import { OffTheList } from '@/components/off-the-list';
import { placesPath, type Place } from '@/lib/places';
import { WorkList } from './customer-work';

/** Where a customer has work done, for those who may see addresses. */
export function CustomerPlaces({ customerId, canAdd }: { customerId: string; canAdd: boolean }) {
  const path = placesPath(customerId);
  return (
    <WorkList<Place>
      what="places"
      title="Places"
      path={path}
      add={canAdd ? { label: 'Add a place', href: `${path}/new` } : undefined}
    >
      {(places) => (
        <ul className="mt-3 border-t-2 border-charcoal">
          {places.map((place) => (
            <li key={place.id} className="border-b border-stone-300">
              <Link
                href={`${path}/${place.id}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:px-3"
              >
                <span className="min-w-0 flex-1 basis-60 break-words">
                  <span className="block text-lg font-semibold">{place.label}</span>
                  <span className="block text-stone-600">
                    {[place.isMain && place.name && 'Main address', place.address ?? 'No address yet'].filter(Boolean).join(', ')}
                  </span>
                </span>
                {!place.isActive && <OffTheList />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </WorkList>
  );
}
