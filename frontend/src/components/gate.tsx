'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { Company, User } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, FormError } from './ui';

function Waiting() {
  return (
    <p role="status" className="py-10 text-stone-600">
      Loading...
    </p>
  );
}

function Problem({ message }: { message: string }) {
  const { reload } = useSession();
  return (
    <div className="mx-auto max-w-md space-y-5 py-10">
      <FormError>{message}</FormError>
      <Button onClick={reload}>Try again</Button>
    </div>
  );
}

function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return <Waiting />;
}

/** For pages that need a login. The API still checks every request itself. */
export function UserOnly({ children }: { children: (session: { user: User; company: Company }) => ReactNode }) {
  const { state } = useSession();
  if (state.status === 'loading') return <Waiting />;
  if (state.status === 'error') return <Problem message={state.message} />;
  if (state.status === 'guest') return <Redirect to="/login" />;
  return children(state);
}

/** For the login and sign-up pages, which make no sense once logged in. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { state } = useSession();
  if (state.status === 'loading') return <Waiting />;
  if (state.status === 'error') return <Problem message={state.message} />;
  if (state.status === 'user') return <Redirect to="/" />;
  return children;
}
