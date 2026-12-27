'use client';

import { useState } from 'react';
import { AddPhotos } from '@/components/add-photos';
import { Problem, Waiting, isManager } from '@/components/gate';
import { ProfilePhotoChoice } from '@/components/photo-choice';
import { PhotoGrid } from '@/components/photo-grid';
import { Button, FormError } from '@/components/ui';
import { api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { messageFor } from '@/lib/messages';
import { sortPhotos, type Photo } from '@/lib/photos';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';

/** The photos of a job, for staff and its contractor. Only staff pages know the customer's id. */
export function JobPhotos({ jobId, customerId }: { jobId: string; customerId?: string }) {
  const path = `/jobs/${jobId}/photos`;
  const { state } = useSession();
  const [message, setMessage] = useState('');
  const [choosing, setChoosing] = useState(false);
  const { data, error, reload } = useLoad<Photo[]>(path, loadAll);
  const canChoose = customerId !== undefined && state.status === 'user' && isManager(state.user);

  function refresh(done: string) {
    setMessage(done);
    reload();
  }

  if (error) return <Section><Problem message={messageFor(error)} retry={reload} /></Section>;
  if (!data) return <Section><Waiting /></Section>;
  const { fromProfile, shared, internal } = sortPhotos(data);

  return (
    <Section>
      <p role="status" className="text-stone-600">
        {message}
      </p>
      {(canChoose || fromProfile.length > 0) && (
        <div className="mt-4">
          {!choosing && <h3 className="text-xl">From the customer&apos;s profile</h3>}
          {choosing && canChoose ? (
            <Choose
              jobId={jobId}
              customerId={customerId}
              before={fromProfile.map((p) => p.id)}
              onCancel={() => setChoosing(false)}
              onSaved={() => {
                setChoosing(false);
                refresh('Profile photos saved');
              }}
            />
          ) : (
            <div className="mt-2 space-y-3">
              {fromProfile.length > 0 ? (
                <PhotoGrid label="From the customer's profile" photos={withoutChanges(fromProfile)} path={path} />
              ) : (
                <p className="text-stone-600">None chosen for this job.</p>
              )}
              {canChoose && (
                <Button type="button" kind="secondary" inline onClick={() => setChoosing(true)}>
                  Choose photos
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {(
        [
          ['Customer can see', shared, true],
          ["Customer can't see", internal, false],
        ] as const
      ).map(([title, photos, visible]) => (
        <div key={title} className="mt-6 rounded-sm border-2 border-stone-300 p-4">
          <h3 className="text-xl">{title}</h3>
          <div className="mt-3 space-y-3">
            {photos.length > 0 ? (
              <PhotoGrid label={title} photos={photos} path={path} canShare onChanged={refresh} />
            ) : (
              <p className="text-stone-600">No photos yet.</p>
            )}
            <AddPhotos
              label="Add photos"
              path={`${path}?visibleToCustomer=${visible}`}
              onAdded={() => refresh('')}
            />
          </div>
        </div>
      ))}
    </Section>
  );
}

/** Profile photos are changed on the customer's page. */
const withoutChanges = (photos: Photo[]) => photos.map((p) => ({ ...p, canChange: false }));

function Section({ children }: { children: React.ReactNode }) {
  return (
    <section aria-labelledby="photos" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 id="photos" className="text-2xl">
        Photos
      </h2>
      {children}
    </section>
  );
}

interface ChooseProps {
  jobId: string;
  customerId: string;
  before: string[];
  onSaved: () => void;
  onCancel: () => void;
}

function Choose({ jobId, customerId, before, onSaved, onCancel }: ChooseProps) {
  const [chosen, setChosen] = useState(before);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setError(null);
    try {
      await api.request('PUT', `/jobs/${jobId}/profile-photos`, { photoIds: chosen });
      onSaved();
    } catch (err) {
      setError(messageFor(err));
      setPending(false);
    }
  }

  return (
    <div className="mt-2 space-y-4">
      <ProfilePhotoChoice customerId={customerId} chosen={chosen} onChange={setChosen} />
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button type="button" inline pending={pending} onClick={save}>
          Save choice
        </Button>
        <Button type="button" kind="secondary" inline disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** What the customer sees: only photos shared with them, and nothing when there are none. */
export function CustomerPhotos({ jobId }: { jobId: string }) {
  const path = `/jobs/${jobId}/photos`;
  const { data, error, reload } = useLoad<Photo[]>(path, loadAll);
  if (error) return <Section><Problem message={messageFor(error)} retry={reload} /></Section>;
  if (!data || data.length === 0) return null;
  return (
    <Section>
      <div className="mt-3">
        <PhotoGrid label="Photos" photos={data} path={path} />
      </div>
    </Section>
  );
}
