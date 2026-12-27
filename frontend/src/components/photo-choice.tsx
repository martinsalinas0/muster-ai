'use client';

import { loadAll } from '@/lib/calendar';
import { messageFor } from '@/lib/messages';
import { photoName, type Photo } from '@/lib/photos';
import { useLoad } from '@/lib/use-load';
import { photoGridClass } from './photo-grid';
import { PhotoImage } from './photo-image';

interface Props {
  customerId: string;
  chosen: string[];
  onChange: (ids: string[]) => void;
}

/** Ticks the photos of a customer's profile to show on a job. */
export function ProfilePhotoChoice({ customerId, chosen, onChange }: Props) {
  const path = `/customers/${customerId}/photos`;
  const { data, error } = useLoad<Photo[]>(path, loadAll);
  return (
    <fieldset>
      <legend className="font-semibold">Photos from the customer&apos;s profile</legend>
      <p className="mb-3 text-sm text-stone-600">
        Tick the ones the contractor should see on this job. The customer never sees them.
      </p>
      {error ? (
        <p className="text-red-700">{messageFor(error)}</p>
      ) : !data ? (
        <p className="text-stone-600">Loading...</p>
      ) : data.length === 0 ? (
        <p className="text-stone-600">This customer has no photos in their profile yet.</p>
      ) : (
        <div className={`max-h-112 overflow-y-auto p-1 ${photoGridClass}`}>
          {data.map((photo) => {
            const on = chosen.includes(photo.id);
            return (
              <label
                key={photo.id}
                className={`block cursor-pointer rounded-sm border-2 p-1.5 ${on ? 'border-brand bg-orange-50' : 'border-stone-300'}`}
              >
                <PhotoImage path={`${path}/${photo.id}`} alt="" className="aspect-square w-full object-cover" />
                <span className="mt-1.5 flex items-start gap-2 text-sm break-words">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => onChange(on ? chosen.filter((id) => id !== photo.id) : [...chosen, photo.id])}
                    className="mt-0.5 size-4 shrink-0 accent-charcoal"
                  />
                  <span className="min-w-0">{photoName(photo)}</span>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
