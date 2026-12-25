import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col md:grid md:grid-cols-[2fr_3fr]">
      <header className="border-b-4 border-brand bg-charcoal px-5 py-4 text-white md:border-r-8 md:border-b-0 md:p-12">
        <p className="font-display text-3xl font-bold md:text-7xl">Muster</p>
        <p className="mt-4 hidden max-w-xs text-xl text-stone-300 md:block">
          Jobs, customers, and crews in one place.
        </p>
      </header>
      <main className="w-full max-w-lg px-5 py-8 md:px-12 md:pt-24">{children}</main>
    </div>
  );
}
