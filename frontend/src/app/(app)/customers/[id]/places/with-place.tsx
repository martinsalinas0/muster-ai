'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import { placesPath, type Place } from '@/lib/places';

interface Props {
  customerId: string;
  placeId: string;
  children: (place: Place) => ReactNode;
}

export function WithPlace({ customerId, placeId, children }: Props) {
  return (
    <WithRecord<Place>
      path={`${placesPath(customerId)}/${encodeURIComponent(placeId)}`}
      missing="This place was not found"
      back={{ href: `/customers/${encodeURIComponent(customerId)}`, label: 'Back to the customer' }}
    >
      {children}
    </WithRecord>
  );
}
