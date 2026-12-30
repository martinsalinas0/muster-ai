'use client';

import { useEffect } from 'react';
import { Button, linkClass } from './ui';

export interface CrashProps {
  error: unknown;
  retry: () => void;
}

/** Shown instead of a page that broke. What went wrong goes to the browser's console, not to the reader. */
export function PageCrashed({ error, retry }: CrashProps) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="max-w-prose">
      <h1 className="text-4xl">Something went wrong</h1>
      <p className="mt-4 text-lg">
        This page stopped working. What you saved before is safe, but anything you were typing may be lost.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button inline onClick={() => retry()}>
          Try again
        </Button>
        {/* A full load, not a Link, so nothing broken is kept. */}
        <a href="/" className={linkClass}>
          Go to the start page
        </a>
      </div>
    </div>
  );
}
