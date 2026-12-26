'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { Job } from '@/lib/jobs';

export function WithJob({ id, children }: { id: string; children: (job: Job) => ReactNode }) {
  return (
    <WithRecord<Job>
      path={`/jobs/${encodeURIComponent(id)}`}
      missing="Job not found"
      back={{ href: '/jobs', label: 'All jobs' }}
    >
      {children}
    </WithRecord>
  );
}
