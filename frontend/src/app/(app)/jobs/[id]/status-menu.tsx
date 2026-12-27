'use client';

import { useState, type ReactNode } from 'react';
import { Button, FormError, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { loadSteps, untickedText } from '@/lib/checklists';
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
  // What is left on the checklist, while asking whether to complete the job anyway.
  const [left, setLeft] = useState('');

  async function change(status: JobStatus, anyway = false) {
    if (saving) return;
    setSaving(status);
    setNote('');
    setError(null);
    setLeft('');
    try {
      if (status === 'completed' && !anyway) {
        const unticked = untickedText(await loadSteps(job.id));
        if (unticked) {
          setLeft(unticked);
          return;
        }
      }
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
            value={saving ?? (left ? 'completed' : job.status)}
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
      {left && (
        <div role="alert" className="space-y-3 rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
          <p className="text-lg font-semibold">{left} on the checklist. The job is not completed yet.</p>
          <div className="flex flex-wrap gap-3">
            <Button inline onClick={() => change('completed', true)}>
              Complete anyway
            </Button>
            <Button inline kind="secondary" onClick={() => setLeft('')}>
              Go back
            </Button>
          </div>
        </div>
      )}
      <FormError>{error}</FormError>
    </>
  );
}
