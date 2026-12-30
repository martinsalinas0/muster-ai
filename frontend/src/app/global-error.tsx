'use client';

import { PageCrashed, type CrashProps } from '@/components/page-crashed';
import './globals.css';

/** For when the frame around every page breaks. It replaces that frame, so it brings its own. */
export default function GlobalError(props: CrashProps) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong | Muster</title>
        <main className="mx-auto max-w-5xl px-5 py-12">
          <PageCrashed {...props} />
        </main>
      </body>
    </html>
  );
}
