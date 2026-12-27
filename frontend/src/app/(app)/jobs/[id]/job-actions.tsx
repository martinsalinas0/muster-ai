'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { isManager } from '@/components/gate';
import { Button, buttonClass } from '@/components/ui';
import type { Job } from '@/lib/jobs';
import { useSession } from '@/lib/session';
import { QuickEdit, type QuickEditKind } from './quick-edit';
import { StatusMenu } from './status-menu';

const quickEdits = { assign: 'Assign', schedule: 'Schedule' } as const;

/** The status menu, quick changes to who and when, Edit, and, for owners and admins, Delete. */
export function JobActions({ job, onChanged }: { job: Job; onChanged: (job: Job) => void }) {
  const router = useRouter();
  const { state } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState<QuickEditKind | null>(null);
  const [note, setNote] = useState('');
  const path = `/jobs/${job.id}`;

  function close(kind: QuickEditKind) {
    setEditing(null);
    document.getElementById(`quick-${kind}`)?.focus();
  }

  return (
    <div className="mt-5 space-y-4">
      <StatusMenu job={job} onChanged={onChanged}>
        {(['assign', 'schedule'] as const).map((kind) => (
          <Button
            key={kind}
            id={`quick-${kind}`}
            kind="secondary"
            inline
            aria-expanded={editing === kind}
            onClick={() => {
              setNote('');
              setEditing(editing === kind ? null : kind);
            }}
          >
            {quickEdits[kind]}
          </Button>
        ))}
        <Link href={`${path}/edit`} className={buttonClass('secondary')}>
          Edit
        </Link>
        {state.status === 'user' && isManager(state.user) && !confirming && (
          <Button kind="secondary" inline onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </StatusMenu>
      {editing && (
        <QuickEdit
          key={editing}
          kind={editing}
          job={job}
          onCancel={() => close(editing)}
          onSaved={(saved) => {
            onChanged(saved);
            setNote(editing === 'assign' ? 'Assignment saved' : 'Schedule saved');
            close(editing);
          }}
        />
      )}
      <p role="status" className="text-stone-600 empty:hidden">
        {note}
      </p>
      {confirming && (
        <ConfirmDelete
          path={path}
          question="Delete this job?"
          consequence={`Its notes, photos, and checklist are deleted too. ${job.repeat && !job.nextJobId ? 'It will not repeat any more. ' : ''}This cannot be undone.`}
          confirm="Delete job"
          cancel="Keep job"
          onCancel={() => setConfirming(false)}
          onDeleted={() => router.replace('/jobs')}
        />
      )}
    </div>
  );
}
