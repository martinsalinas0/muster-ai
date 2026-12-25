'use client';

import { useState } from 'react';
import { UserOnly } from '@/components/gate';
import { FormError } from '@/components/ui';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';

const roleNames = { owner: 'Owner', employee: 'Employee', contractor: 'Contractor', customer: 'Customer' };

export function Home() {
  const { state, logout } = useSession();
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
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <span className="font-display text-3xl font-bold">Muster</span>
          {state.status === 'user' && (
            <button
              type="button"
              onClick={leave}
              disabled={leaving}
              className="cursor-pointer rounded-sm border-2 border-stone-400 px-4 py-1.5 font-semibold hover:border-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
            >
              Log out
            </button>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">
        <UserOnly>
          {({ user, company }) => (
            <>
              <FormError>{error}</FormError>
              <h1 className="mt-2 text-4xl break-words sm:text-5xl">{company.name}</h1>
              <dl className="mt-6 grid max-w-xl grid-cols-[auto_1fr] gap-x-8 gap-y-3 border-t-2 border-stone-200 pt-6 text-lg">
                <dt className="text-stone-600">Name</dt>
                <dd className="font-semibold break-words">{user.name}</dd>
                <dt className="text-stone-600">Role</dt>
                <dd className="font-semibold">{roleNames[user.role]}</dd>
                <dt className="text-stone-600">Login email</dt>
                <dd className="min-w-0 font-semibold break-words">{user.email}</dd>
              </dl>
            </>
          )}
        </UserOnly>
      </main>
    </>
  );
}
