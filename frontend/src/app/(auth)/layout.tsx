import type { ReactNode } from 'react';
import { focus } from '@/components/classes';
import { LegalLinks } from '@/components/legal-links';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col md:grid md:grid-cols-[2fr_3fr]">
      <header className="border-b-4 border-brand bg-charcoal px-5 py-4 text-white md:border-r-8 md:border-b-0 md:p-12">
        <p className="font-display text-3xl font-bold md:text-7xl">Muster</p>
        <p className="mt-4 hidden max-w-xs text-xl text-stone-300 md:block">
          Jobs, customers, and crews in one place.
        </p>
      </header>
      <div className="flex flex-1 flex-col">
        <main className="w-full max-w-lg flex-1 px-5 py-8 md:px-12 md:pt-24">{children}</main>
        <footer className="px-5 py-4 text-stone-600 md:px-12">
          <LegalLinks className={`inline-block py-2 underline underline-offset-3 hover:text-charcoal ${focus}`} />
        </footer>
      </div>
    </div>
  );
}
