'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { Job, SharedJob } from '@/lib/jobs';

/** Loads a job. Ask for a `SharedJob` unless only owners and employees get here. */
export function WithJob<T extends SharedJob = Job>({ id, children }: { id: string; children: (job: T) => ReactNode }) {
  return (
    <WithRecord<T>
      path={`/jobs/${encodeURIComponent(id)}`}
      missing="Job not found"
      back={{ href: '/jobs', label: 'All jobs' }}
    >
      {children}
    </WithRecord>
  );
}
