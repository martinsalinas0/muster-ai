'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, FormError, Select, buttonClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { JOB_STATUSES, statusNames, type Job, type JobStatus } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';

/** The status menu, Edit, and, for owners, Delete. */
export function JobActions({ job, onChanged }: { job: Job; onChanged: (job: Job) => void }) {
  const { state } = useSession();
  const [saving, setSaving] = useState<JobStatus | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const path = `/jobs/${job.id}`;

  async function changeStatus(status: JobStatus) {
    if (saving) return;
    setSaving(status);
    setNote('');
    setError(null);
    try {
      onChanged(await api.request<Job>('PATCH', path, { status }));
      setNote('Status saved');
    } catch (err) {
      setError(`The status was not changed. ${messageFor(err)}`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-56">
          <Select
            label="Change status"
            value={saving ?? job.status}
            aria-busy={saving !== null}
            onChange={(e) => changeStatus(e.target.value as JobStatus)}
          >
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusNames[s]}
              </option>
            ))}
          </Select>
        </div>
        <Link href={`${path}/edit`} className={buttonClass('secondary')}>
          Edit
        </Link>
        {state.status === 'user' && state.user.role === 'owner' && !confirming && (
          <Button kind="secondary" inline onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
        <p role="status" className="py-3 text-stone-600">
          {saving ? 'Saving...' : note}
        </p>
      </div>
      <FormError>{error}</FormError>
      {confirming && <ConfirmDelete path={path} onCancel={() => setConfirming(false)} />}
    </div>
  );
}

function ConfirmDelete({ path, onCancel }: { path: string; onCancel: () => void }) {
  const router = useRouter();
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
    router.replace('/jobs');
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="group"
      aria-label="Delete this job?"
      className="space-y-4 border-l-4 border-red-700 bg-red-50 p-4 outline-none"
    >
      <p className="text-lg">
        <strong>Delete this job?</strong> Its notes are deleted too. This cannot be undone.
      </p>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button kind="danger" inline pending={deleting} onClick={remove}>
          Delete job
        </Button>
        <Button kind="secondary" inline disabled={deleting} onClick={onCancel}>
          Keep job
        </Button>
      </div>
    </div>
  );
}
