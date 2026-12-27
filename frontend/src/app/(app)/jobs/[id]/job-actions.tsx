'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { isManager } from '@/components/gate';
import { Button, buttonClass } from '@/components/ui';
import type { Job } from '@/lib/jobs';
import { useSession } from '@/lib/session';
import { StatusMenu } from './status-menu';

/** The status menu, Edit, and, for owners, Delete. */
export function JobActions({ job, onChanged }: { job: Job; onChanged: (job: Job) => void }) {
  const router = useRouter();
  const { state } = useSession();
  const [confirming, setConfirming] = useState(false);
  const path = `/jobs/${job.id}`;

  return (
    <div className="mt-5 space-y-4">
      <StatusMenu job={job} onChanged={onChanged}>
        <Link href={`${path}/edit`} className={buttonClass('secondary')}>
          Edit
        </Link>
        {state.status === 'user' && isManager(state.user) && !confirming && (
          <Button kind="secondary" inline onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </StatusMenu>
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
