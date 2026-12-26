'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { linkClass } from '@/components/ui';
import type { Job } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

/** Loads one job, or says that there is none. */
export function WithJob({ id, children }: { id: string; children: (job: Job) => ReactNode }) {
  const { data: job, error, reload } = useLoad<Job>(`/jobs/${encodeURIComponent(id)}`);

  // A malformed id in the address is refused with 400.
  if (error && (error.status === 404 || error.status === 400)) {
    return (
      <>
        <h1 className="text-4xl">Job not found</h1>
        <p className="mt-3 mb-5 text-lg">It may have been deleted, or the address may be wrong.</p>
        <Link href="/jobs" className={linkClass}>
          All jobs
        </Link>
      </>
    );
  }
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!job) return <Waiting />;
  return children(job);
}
