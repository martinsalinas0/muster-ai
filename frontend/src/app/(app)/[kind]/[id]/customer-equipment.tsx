'use client';

import Link from 'next/link';
import { EquipmentRows } from '@/components/equipment-rows';
import { Problem, Waiting } from '@/components/gate';
import { buttonClass } from '@/components/ui';
import { loadAll } from '@/lib/calendar';
import type { Equipment } from '@/lib/equipment';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

/** All of a customer's equipment, or only what is at one of their places. */
export function CustomerEquipment({ customerId, placeId }: { customerId: string; placeId?: string }) {
  const place = placeId ? `&placeId=${placeId}` : '';
  const { data, error, reload } = useLoad<Equipment[]>(`/equipment?customerId=${customerId}${place}`, loadAll);
  return (
    <section aria-labelledby="equipment" className="mt-8 max-w-3xl">
      <h2 id="equipment" className="text-2xl">
        {placeId ? 'Equipment here' : 'Equipment'}
      </h2>
      <p className="text-stone-600">
        The customer sees these in their login, but not your notes. A contractor sees only what is on their job.
      </p>
      <div className="mt-3 space-y-4">
        {error ? (
          <Problem message={messageFor(error)} retry={reload} />
        ) : !data ? (
          <Waiting />
        ) : data.length === 0 ? (
          <p className="text-lg text-stone-600">No equipment yet.</p>
        ) : (
          <EquipmentRows items={data} />
        )}
        <Link href={`/equipment/new?customer=${customerId}${placeId ? `&place=${placeId}` : ''}`} className={buttonClass('secondary')}>
          Add equipment
        </Link>
      </div>
    </section>
  );
}
