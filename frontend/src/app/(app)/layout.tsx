'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { UserOnly, isStaff } from '@/components/gate';
import { FormError } from '@/components/ui';
import { KINDS } from '@/lib/people';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';

const outline = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand';

const menu = [
  { href: '/', label: 'Home', staffOnly: true },
  { href: '/jobs', label: 'Jobs', staffOnly: false },
  ...Object.entries(KINDS).map(([kind, { title }]) => ({ href: `/${kind}`, label: title, staffOnly: true })),
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const { state, logout } = useSession();
  const pathname = usePathname();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    setError(null);
    try {
      await logout();
    } catch (err) {
      setError(`You are still logged in. ${messageFor(err)}`);
    } finally {
      setLeaving(false);
    }
  }

  return (
    <>
      <header className="border-b-4 border-brand bg-charcoal text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <Link href="/" className={`font-display text-3xl font-bold ${outline}`}>
            Muster
          </Link>
          {state.status === 'user' && (
            <>
              <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-x-4 md:order-none md:w-auto md:gap-x-5">
                {menu
                  .filter(({ staffOnly }) => !staffOnly || isStaff(state.user))
                  .map(({ href, label }) => {
                    const here = pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
                    return (
                      <Link
                        key={href}
                        href={href}
                        aria-current={here ? 'page' : undefined}
                        className={`border-b-2 py-1 font-semibold hover:border-white ${outline} ${
                          here ? 'border-brand' : 'border-transparent'
                        }`}
                      >
                        {label}
                      </Link>
                    );
                  })}
              </nav>
              <span className="hidden min-w-0 flex-1 truncate text-right text-stone-300 sm:block">{state.company.name}</span>
              <Link
                href="/account"
                aria-current={pathname === '/account' ? 'page' : undefined}
                className={`ml-auto border-b-2 py-1 font-semibold hover:border-white sm:ml-0 ${outline} ${
                  pathname === '/account' ? 'border-brand' : 'border-transparent'
                }`}
              >
                Account
              </Link>
              <button
                type="button"
                onClick={leave}
                disabled={leaving}
                className={`shrink-0 cursor-pointer rounded-sm border-2 border-stone-400 px-4 py-1.5 font-semibold hover:border-white disabled:opacity-60 ${outline}`}
              >
                Log out
              </button>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">
        <FormError>{error}</FormError>
        <UserOnly>{() => children}</UserOnly>
      </main>
    </>
  );
}
