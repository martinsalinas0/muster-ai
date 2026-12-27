'use client';

import { useState } from 'react';
import { Button, FormError } from '@/components/ui';
import { formatTime, type SharedJob } from '@/lib/jobs';
import { canBeOnTheWay, emailCustomer, emailProblem, visitEmailLabel } from '@/lib/visits';

interface Props<T> {
  job: T;
  onChanged: (job: T) => void;
  /** Contractors can only say that they are on the way. */
  onTheWayOnly?: boolean;
}

/** Buttons that email the customer about the visit, and when that was last done. */
export function VisitEmails<T extends SharedJob>({ job, onChanged, onTheWayOnly = false }: Props<T>) {
  const [sending, setSending] = useState<'visit' | 'on_the_way' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const label = onTheWayOnly ? null : visitEmailLabel(job);
  const onTheWay = canBeOnTheWay(job);
  const sent = [
    job.visitEmailedAt && `Customer emailed about the visit: ${formatTime(job.visitEmailedAt)}`,
    job.onTheWayEmailedAt && `"On my way" emailed to the customer: ${formatTime(job.onTheWayEmailedAt)}`,
  ].filter(Boolean);
  if (!label && !onTheWay && sent.length === 0) return null;

  async function send(kind: 'visit' | 'on_the_way') {
    if (sending) return;
    setSending(kind);
    setError(null);
    try {
      onChanged(await emailCustomer<T>(job.id, kind));
    } catch (err) {
      setError(`The customer was not emailed. ${emailProblem(err)}`);
    } finally {
      setSending(null);
    }
  }

  return (
    <div className="mt-5 space-y-3">
      <div className="flex flex-wrap gap-3">
        {onTheWay && (
          <Button type="button" kind="secondary" inline disabled={sending !== null} onClick={() => send('on_the_way')}>
            {sending === 'on_the_way' ? 'Sending...' : 'On my way'}
          </Button>
        )}
        {label && (
          <Button type="button" kind="secondary" inline disabled={sending !== null} onClick={() => send('visit')}>
            {sending === 'visit' ? 'Sending...' : label}
          </Button>
        )}
      </div>
      <div role="status" className="text-stone-600">
        {sent.map((line) => (
          <p key={String(line)}>{line}</p>
        ))}
      </div>
      <FormError>{error}</FormError>
    </div>
  );
}
