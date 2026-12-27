'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EquipmentLine, EquipmentRows } from '@/components/equipment-rows';
import { Problem, Waiting, isManager } from '@/components/gate';
import { Button, FormError, buttonClass } from '@/components/ui';
import { api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import type { Equipment } from '@/lib/equipment';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';

/** What the job is about, for staff and its contractor. Only staff pages pass the customer. */
export function JobEquipment({ jobId, customerId, placeId }: { jobId: string; customerId?: string; placeId?: string | null }) {
  const { state } = useSession();
  const [choosing, setChoosing] = useState(false);
  const { data, error, reload } = useLoad<Equipment[]>(`/equipment?jobId=${jobId}`, loadAll);
  const canChoose = customerId !== undefined && state.status === 'user' && isManager(state.user);

  return (
    <section aria-labelledby="equipment" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 id="equipment" className="text-2xl">
        Equipment
      </h2>
      <div className="mt-3 space-y-4">
        {error ? (
          <Problem message={messageFor(error)} retry={reload} />
        ) : !data ? (
          <Waiting />
        ) : choosing && canChoose ? (
          <Choose
            jobId={jobId}
            customerId={customerId}
            placeId={placeId}
            before={data.map((item) => item.id)}
            onCancel={() => setChoosing(false)}
            onSaved={() => {
              setChoosing(false);
              reload();
            }}
          />
        ) : (
          <>
            {data.length > 0 ? <EquipmentRows items={data} /> : <p className="text-lg text-stone-600">None on this job yet.</p>}
            <div className="flex flex-wrap gap-3">
              {canChoose && (
                <Button kind="secondary" inline onClick={() => setChoosing(true)}>
                  Choose equipment
                </Button>
              )}
              <Link href={`/equipment/new?job=${jobId}`} className={buttonClass('secondary')}>
                Add new equipment
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

interface ChooseProps {
  jobId: string;
  customerId: string;
  placeId?: string | null;
  before: string[];
  onSaved: () => void;
  onCancel: () => void;
}

function Choose({ jobId, customerId, placeId, before, onSaved, onCancel }: ChooseProps) {
  const { data, error } = useLoad<Equipment[]>(`/equipment?customerId=${customerId}`, loadAll);
  const [chosen, setChosen] = useState(before);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setProblem(null);
    try {
      await api.request('PUT', `/jobs/${jobId}/equipment`, { equipmentIds: chosen });
      onSaved();
    } catch (err) {
      setProblem(messageFor(err));
      setPending(false);
    }
  }

  // What is no longer in use is only offered while it is still on the job.
  const inUse = data?.filter((item) => item.isActive || before.includes(item.id));
  // What is at the job's place comes first.
  const isHere = (item: Equipment) => Boolean(placeId) && item.placeId === placeId;
  const offered = inUse && [...inUse.filter(isHere), ...inUse.filter((item) => !isHere(item))];
  return (
    <fieldset className="space-y-4">
      <legend className="text-stone-600">Tick what this job is about. The contractor on the job sees it too.</legend>
      {error ? (
        <p className="text-red-700">{messageFor(error)}</p>
      ) : !offered ? (
        <p className="text-stone-600">Loading...</p>
      ) : offered.length === 0 ? (
        <p className="text-lg">This customer has no equipment yet.</p>
      ) : (
        <ul className="border-t border-stone-300">
          {offered.map((item) => (
            <li key={item.id} className="border-b border-stone-300">
              <label className="flex cursor-pointer items-start gap-3 py-3">
                <input
                  type="checkbox"
                  checked={chosen.includes(item.id)}
                  onChange={(e) => setChosen(e.target.checked ? [...chosen, item.id] : chosen.filter((id) => id !== item.id))}
                  className="mt-0.5 size-6 shrink-0 cursor-pointer accent-charcoal"
                />
                <span className="min-w-0 break-words">
                  <span className="block text-lg font-semibold">{item.name}</span>
                  <EquipmentLine item={item} />
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <FormError>{problem}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button type="button" inline pending={pending} disabled={!offered} onClick={save}>
          Save choice
        </Button>
        <Button type="button" kind="secondary" inline disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </fieldset>
  );
}
