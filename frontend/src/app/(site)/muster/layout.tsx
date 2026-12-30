import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/classes';
import { LegalLinks } from '@/components/legal-links';
import { MakerLink } from './maker-link';
import { SiteTabs } from './site-tabs';

const outline = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand';

/** The public pages about Muster, for people who do not use it yet. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b-4 border-brand bg-charcoal text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-1 px-5 py-3">
          <div className="flex items-baseline gap-2">
            <Link href="/muster" className={`rounded-sm font-display text-3xl font-bold ${outline}`}>
              Muster
            </Link>
            <span className="text-stone-300">
              by <MakerLink className={`rounded-sm py-2 underline hover:text-white ${outline}`} />
            </span>
          </div>
          <SiteTabs />
          <Link href="/login" className={`ml-auto py-2 font-semibold hover:underline ${outline}`}>
            Log in
          </Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <section aria-labelledby="start" className="border-t-2 border-stone-200 bg-orange-50">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-12 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 id="start" className="text-4xl">
              Want Muster for your company?
            </h2>
            <p className="mt-2 max-w-prose text-lg">
              Tell us who you are and what you do. Once you are approved, you get an email with a link to set up your
              company.
            </p>
          </div>
          <Link href="/request-access" className={`shrink-0 ${buttonClass()}`}>
            Request access
          </Link>
        </div>
      </section>
      <footer className="bg-charcoal text-stone-300">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-2 px-5 py-6">
          <p>
            Muster is made by <MakerLink className={`rounded-sm py-2 underline hover:text-white ${outline}`} />.
          </p>
          <LegalLinks className={`rounded-sm py-2 underline hover:text-white ${outline}`} />
        </div>
      </footer>
    </div>
  );
}
