'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/jobs';
import { photoName, type Photo } from '@/lib/photos';
import { useForm } from '@/lib/use-form';
import { ConfirmDelete } from './confirm';
import { PhotoImage } from './photo-image';
import { Button, Checkbox, Field, FormError } from './ui';

export const photoGridClass = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4';

interface Props {
  /** What the list is called. */
  label: string;
  photos: Photo[];
  /** The API address the photos are under. */
  path: string;
  /** Photos on a job can be shared with the customer or not. */
  canShare?: boolean;
  onChanged?: (message: string) => void;
}

/** Small pictures that open large. */
export function PhotoGrid({ label, photos, path, canShare, onChanged }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = photos.find((p) => p.id === openId);
  return (
    <>
      <ul aria-label={label} className={photoGridClass}>
        {photos.map((photo) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-label={`Open ${photoName(photo)}`}
              onClick={() => setOpenId(photo.id)}
              className="block w-full cursor-pointer text-left hover:opacity-90 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
            >
              <PhotoImage path={`${path}/${photo.id}`} alt="" className="aspect-square w-full rounded-sm object-cover" />
              {photo.caption && <span className="mt-1 line-clamp-2 block text-sm break-words">{photo.caption}</span>}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <PhotoWindow
          key={open.id}
          photo={open}
          path={`${path}/${open.id}`}
          canShare={canShare}
          onClose={() => setOpenId(null)}
          onChanged={(message) => {
            setOpenId(null);
            onChanged?.(message);
          }}
        />
      )}
    </>
  );
}

interface WindowProps {
  photo: Photo;
  path: string;
  canShare: boolean | undefined;
  onClose: () => void;
  onChanged: (message: string) => void;
}

function PhotoWindow({ photo, path, canShare, onClose, onChanged }: WindowProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [deleting, setDeleting] = useState(false);
  const form = useForm(async (values) => {
    const caption = (values.caption ?? '').trim() || null;
    const visibleToCustomer = values.visibleToCustomer === 'on';
    const body = {
      ...(caption !== photo.caption && { caption }),
      ...(canShare && visibleToCustomer !== photo.visibleToCustomer && { visibleToCustomer }),
    };
    if (Object.keys(body).length === 0) return onClose();
    await api.request('PATCH', path, body);
    onChanged('Photo saved');
  });

  // Closing before it is removed gives the focus back to the page.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!form.pending) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(56rem,calc(100vw-2rem))] overflow-y-auto rounded-sm border-t-4 border-brand p-4 text-charcoal backdrop:bg-black/70 sm:p-6"
    >
      <PhotoImage path={path} alt={photoName(photo)} className="h-[55dvh] w-full object-contain" />
      <h2 id={titleId} className="mt-4 text-2xl break-words">
        {photo.caption ?? 'Photo'}
      </h2>
      <p className="text-stone-600">
        Added by {photo.uploadedByName}, {formatTime(photo.createdAt)}
      </p>
      {deleting ? (
        <div className="mt-4">
          <ConfirmDelete
            path={path}
            question="Delete this photo?"
            consequence="This cannot be undone."
            confirm="Delete photo"
            cancel="Keep photo"
            onCancel={() => setDeleting(false)}
            onDeleted={() => onChanged('Photo deleted')}
          />
        </div>
      ) : photo.canChange ? (
        <form method="post" onSubmit={form.onSubmit} className="mt-4 space-y-3">
          <Field
            label="Caption"
            name="caption"
            maxLength={300}
            autoComplete="off"
            defaultValue={photo.caption ?? ''}
            error={form.fields.caption}
          />
          {canShare && (
            <Checkbox label="Customer can see this" name="visibleToCustomer" defaultChecked={photo.visibleToCustomer} />
          )}
          <FormError>{form.message}</FormError>
          <div className="flex flex-wrap gap-3">
            <Button inline pending={form.pending}>
              Save
            </Button>
            <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onClose}>
              Close
            </Button>
            <Button type="button" kind="secondary" inline disabled={form.pending} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <Button type="button" kind="secondary" inline onClick={onClose}>
            Close
          </Button>
        </div>
      )}
    </dialog>
  );
}
