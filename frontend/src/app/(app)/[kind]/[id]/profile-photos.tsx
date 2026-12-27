'use client';

import { useState } from 'react';
import { AddPhotos } from '@/components/add-photos';
import { Problem, Waiting } from '@/components/gate';
import { PhotoGrid } from '@/components/photo-grid';
import { loadAll } from '@/lib/calendar';
import { messageFor } from '@/lib/messages';
import type { Photo } from '@/lib/photos';
import { useLoad } from '@/lib/use-load';

/** The photos kept in a customer's profile, such as their equipment. */
export function ProfilePhotos({ customerId, canAdd }: { customerId: string; canAdd: boolean }) {
  const path = `/customers/${customerId}/photos`;
  const [message, setMessage] = useState('');
  const { data, error, reload } = useLoad<Photo[]>(path, loadAll);
  return (
    <section aria-labelledby="photos" className="mt-8">
      <h2 id="photos" className="text-2xl">
        Photos
      </h2>
      <p className="text-stone-600">
        The customer never sees these. A contractor sees only the ones chosen for their job.
      </p>
      {canAdd && (
        <div className="mt-3">
          <AddPhotos
            label="Add photos"
            path={path}
            onAdded={() => {
              setMessage('');
              reload();
            }}
          />
        </div>
      )}
      <p role="status" className="text-stone-600">
        {message}
      </p>
      <div className="mt-3">
        {error ? (
          <Problem message={messageFor(error)} retry={reload} />
        ) : !data ? (
          <Waiting />
        ) : data.length === 0 ? (
          <p className="text-lg text-stone-600">No photos yet.</p>
        ) : (
          <PhotoGrid
            label="Photos"
            photos={data}
            path={path}
            onChanged={(done) => {
              setMessage(done);
              reload();
            }}
          />
        )}
      </div>
    </section>
  );
}
