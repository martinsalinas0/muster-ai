'use client';

import { useState, type ReactNode } from 'react';
import { FormError, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { JOB_STATUSES, statusNames, type JobStatus, type SharedJob } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';

interface Props<T> {
  job: T;
  onChanged: (job: T) => void;
  /** Buttons shown beside the menu. */
  children?: ReactNode;
}

/** Changes a job's status as soon as one is chosen. */
export function StatusMenu<T extends SharedJob>({ job, onChanged, children }: Props<T>) {
  const [saving, setSaving] = useState<JobStatus | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function change(status: JobStatus) {
    if (saving) return;
    setSaving(status);
    setNote('');
    setError(null);
    try {
      const saved = await api.request<T>('PATCH', `/jobs/${job.id}`, { status });
      onChanged(saved);
      setNote(saved.nextJobId && !job.nextJobId ? 'Status saved, and the next job created' : 'Status saved');
    } catch (err) {
      setError(`The status was not changed. ${messageFor(err)}`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-56">
          <Select
            label="Change status"
            value={saving ?? job.status}
            aria-busy={saving !== null}
            onChange={(e) => change(e.target.value as JobStatus)}
          >
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusNames[s]}
              </option>
            ))}
          </Select>
        </div>
        {children}
        <p role="status" className="py-3 text-stone-600">
          {saving ? 'Saving...' : note}
        </p>
      </div>
      <FormError>{error}</FormError>
    </>
  );
}
