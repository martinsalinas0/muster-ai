'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import { Problem, Waiting } from './gate';
import { linkClass } from './ui';

interface Props<T> {
  path: string;
  /** For example "Job not found". */
  missing: string;
  back: { href: string; label: string };
  children: (record: T) => ReactNode;
}

/** Loads one record, or says that there is none. */
export function WithRecord<T>({ path, missing, back, children }: Props<T>) {
  const { data, error, reload } = useLoad<T>(path);

  // A malformed id in the address is refused with 400.
  if (error && (error.status === 404 || error.status === 400)) {
    return (
      <>
        <h1 className="text-4xl">{missing}</h1>
        <p className="mt-3 mb-5 text-lg">It may have been deleted, or the address may be wrong.</p>
        <Link href={back.href} className={linkClass}>
          {back.label}
        </Link>
      </>
    );
  }
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  return children(data);
}
