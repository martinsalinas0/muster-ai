'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { Button, FormError } from './ui';

interface Props {
  /** The API address of what to delete. */
  path: string;
  question: string;
  consequence: string;
  confirm: string;
  cancel: string;
  onDeleted: () => void;
  onCancel: () => void;
}

/** Asks on the page before deleting something, then deletes it. */
export function ConfirmDelete({ path, question, consequence, confirm, cancel, onDeleted, onCancel }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => box.current?.focus(), []);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await api.request('DELETE', path);
    } catch (err) {
      // Someone else may have deleted it first.
      if (!(err instanceof ApiError && err.status === 404)) {
        setError(messageFor(err));
        setDeleting(false);
        return;
      }
    }
    onDeleted();
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="group"
      aria-label={question}
      className="space-y-4 border-l-4 border-red-700 bg-red-50 p-4 outline-none"
    >
      <p className="text-lg">
        <strong>{question}</strong> {consequence}
      </p>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button kind="danger" inline pending={deleting} onClick={remove}>
          {confirm}
        </Button>
        <Button kind="secondary" inline disabled={deleting} onClick={onCancel}>
          {cancel}
        </Button>
      </div>
    </div>
  );
}
