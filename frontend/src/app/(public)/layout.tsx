import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// These addresses are private: keep them out of search engines and other sites' logs.
export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

/** Pages a customer opens from an email, without a login. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b-4 border-brand bg-charcoal text-white print:hidden">
        <p className="mx-auto max-w-5xl px-5 py-3 font-display text-3xl font-bold">Muster</p>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
    </>
  );
}
