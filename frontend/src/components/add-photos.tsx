'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { PhotoError, addedMessage, shrinkPhoto } from '@/lib/photos';
import { FormError, buttonClass } from './ui';

interface Props {
  label: string;
  /** Where to send each picture. */
  path: string;
  onAdded: () => void;
}

/** Picks pictures, or takes one with a phone's camera, and sends them one by one. */
export function AddPhotos({ label, path, onAdded }: Props) {
  const id = useId();
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = [...(input.files ?? [])];
    if (files.length === 0) return;
    setMessage('');
    setError(null);
    let added = 0;
    let problem: string | null = null;
    for (const [i, file] of files.entries()) {
      setProgress(files.length === 1 ? 'Adding the photo...' : `Adding photo ${i + 1} of ${files.length}...`);
      try {
        await api.request('POST', path, await shrinkPhoto(file));
        added++;
      } catch (err) {
        problem = err instanceof PhotoError ? err.message : messageFor(err);
        // A file that cannot be read says nothing about the next one; a refusal does.
        if (err instanceof ApiError) break;
      }
    }
    // Lets the same picture be picked again.
    input.value = '';
    setProgress(null);
    setMessage(addedMessage(added, files.length - added));
    setError(problem);
    if (added > 0) onAdded();
  }

  return (
    <div>
      <input
        id={id}
        type="file"
        accept="image/*"
        multiple
        disabled={progress !== null}
        onChange={onPick}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        className={`${buttonClass('secondary')} peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange-700 ${progress ? 'cursor-default opacity-60' : ''}`}
      >
        {label}
      </label>
      <p role="status" className="mt-1 text-stone-600">
        {progress ?? message}
      </p>
      <FormError>{error}</FormError>
    </div>
  );
}
