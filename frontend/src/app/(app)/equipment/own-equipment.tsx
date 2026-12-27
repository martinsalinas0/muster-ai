'use client';

import { EquipmentRows } from '@/components/equipment-rows';
import { Problem, Redirect, UserOnly, Waiting } from '@/components/gate';
import { loadAll } from '@/lib/calendar';
import type { Equipment } from '@/lib/equipment';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

/** For customers. Staff find equipment under its customer, and contractors on their jobs. */
export function OwnEquipment() {
  return <UserOnly>{({ user }) => (user.role === 'customer' ? <List /> : <Redirect to="/" />)}</UserOnly>;
}

function List() {
  const { data, error, reload } = useLoad<Equipment[]>('/equipment', loadAll);
  return (
    <div className="max-w-3xl">
      <h1 className="mb-5 text-4xl">Your equipment</h1>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.length === 0 ? (
        <p className="text-lg text-stone-600">Nothing has been added yet.</p>
      ) : (
        <EquipmentRows items={data} />
      )}
    </div>
  );
}
