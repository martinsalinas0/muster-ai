'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { useLinkToken } from '@/lib/use-link-token';

/** Why a link may have stopped working, besides a newer email. */
const ENDED = {
  invoice: 'the invoice may have been cancelled',
  quote: 'the quote may have been cancelled',
  'job-report': 'the job may have been opened again',
};

interface Props<T> {
  what: keyof typeof ENDED;
  children: (record: T, token: string, onChanged: (record: T) => void) => ReactNode;
}

/** Opens what a private link points to, or says that the link does not work. */
export function WithLink<T>({ what, children }: Props<T>) {
  const token = useLinkToken();
  const [attempt, setAttempt] = useState(0);
  const [record, setRecord] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token) return;
    let current = true;
    setError(null);
    setRecord(null);
    api.openLink<T>(what, token).then(
      (found) => {
        if (current) setRecord(found);
      },
      (err: unknown) => {
        if (current) setError(err);
      },
    );
    return () => {
      current = false;
    };
  }, [what, token, attempt]);

  if (token === '' || (error instanceof ApiError && (error.status === 404 || error.status === 400))) {
    return (
      <>
        <h1 className="text-4xl">This link does not work</h1>
        <p className="mt-3 max-w-prose text-lg">
          It may have been replaced by a newer email, or {ENDED[what]}. Look for a newer email, or
          contact the company that sent it.
        </p>
      </>
    );
  }
  if (error) return <Problem message={messageFor(error)} retry={() => setAttempt((n) => n + 1)} />;
  if (!token || !record) return <Waiting />;
  return children(record, token, setRecord);
}
