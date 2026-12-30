'use client';

import { PageCrashed, type CrashProps } from '@/components/page-crashed';

export default function PageError(props: CrashProps) {
  return (
    <main className="mx-auto max-w-5xl px-5 py-12">
      <PageCrashed {...props} />
    </main>
  );
}
