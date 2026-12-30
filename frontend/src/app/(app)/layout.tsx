'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { UserOnly, isStaff, seesInvoices } from '@/components/gate';
import { StaffFrame } from '@/components/side-menu';
import { FormError } from '@/components/ui';
import type { User } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';

const outline = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand';

/** For customers and contractors. Staff have the side menu instead. */
const menu: { href: string; label: string; shows: (user: User) => boolean }[] = [
  { href: '/jobs', label: 'Jobs', shows: () => true },
  { href: '/route', label: 'Route', shows: (user) => user.role === 'contractor' },
  { href: '/quotes', label: 'Quotes', shows: seesInvoices },
  { href: '/invoices', label: 'Invoices', shows: seesInvoices },
  { href: '/requests', label: 'Requests', shows: (user) => user.role === 'customer' },
  { href: '/pay', label: 'Pay', shows: (user) => user.role === 'contractor' },
  { href: '/paperwork', label: 'Paperwork', shows: (user) => user.role === 'contractor' },
  { href: '/equipment', label: 'Equipment', shows: (user) => user.role === 'customer' },
  { href: '/help', label: 'Help', shows: () => true },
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

  const page = (
    <>
      <FormError>{error}</FormError>
      <UserOnly>{() => children}</UserOnly>
    </>
  );

  if (state.status === 'user' && isStaff(state.user)) {
    return (
      <StaffFrame user={state.user} companyName={state.company.name} onLeave={leave} leaving={leaving}>
        {page}
      </StaffFrame>
    );
  }

  return (
    <>
      <header className="print:hidden border-b-4 border-brand bg-charcoal text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <Link href="/" className={`font-display text-3xl font-bold ${outline}`}>
            Muster
          </Link>
          {state.status === 'user' && (
            <>
              <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-x-4 md:order-none md:w-auto md:gap-x-5">
                {menu
                  .filter(({ shows }) => shows(state.user))
                  .map(({ href, label }) => {
                    const here = pathname === href || pathname.startsWith(`${href}/`);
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
      <main className="mx-auto max-w-5xl px-5 py-8">{page}</main>
    </>
  );
}
