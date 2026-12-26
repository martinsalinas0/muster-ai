'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { Button, FormError } from './ui';

interface Texts {
  question: string;
  consequence: string;
  confirm: string;
  cancel: string;
  onCancel: () => void;
}

/** Asks on the page before doing something. The action takes it from there. */
export function Confirm({
  question,
  consequence,
  confirm,
  cancel,
  onCancel,
  action,
  kind = 'danger',
}: Texts & { action: () => Promise<void>; kind?: 'danger' | 'primary' }) {
  const box = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => box.current?.focus(), []);

  async function run() {
    setPending(true);
    setError(null);
    try {
      // Stays pending on success, while the page moves on.
      await action();
    } catch (err) {
      setError(messageFor(err));
      setPending(false);
    }
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="group"
      aria-label={question}
      className={`space-y-4 border-l-4 p-4 outline-none ${kind === 'danger' ? 'border-red-700 bg-red-50' : 'border-brand bg-orange-50'}`}
    >
      <p className="text-lg">
        <strong>{question}</strong> {consequence}
      </p>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button kind={kind} inline pending={pending} onClick={run}>
          {confirm}
        </Button>
        <Button kind="secondary" inline disabled={pending} onClick={onCancel}>
          {cancel}
        </Button>
      </div>
    </div>
  );
}

/** Asks before deleting what is at an API address, then deletes it. */
export function ConfirmDelete({ path, onDeleted, ...texts }: Texts & { path: string; onDeleted: () => void }) {
  return (
    <Confirm
      {...texts}
      action={async () => {
        try {
          await api.request('DELETE', path);
        } catch (err) {
          // Someone else may have deleted it first.
          if (!(err instanceof ApiError && err.status === 404)) throw err;
        }
        onDeleted();
      }}
    />
  );
}
