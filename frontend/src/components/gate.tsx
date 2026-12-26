'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { Company, User } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, FormError } from './ui';

export function Waiting() {
  return (
    <p role="status" className="py-10 text-stone-600">
      Loading...
    </p>
  );
}

export function Problem({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="mx-auto max-w-md space-y-5 py-10">
      <FormError>{message}</FormError>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}

export function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return <Waiting />;
}

/** For pages that need a login. The API still checks every request itself. */
export function UserOnly({ children }: { children: (session: { user: User; company: Company }) => ReactNode }) {
  const { state, reload } = useSession();
  if (state.status === 'loading') return <Waiting />;
  if (state.status === 'error') return <Problem message={state.message} retry={reload} />;
  if (state.status === 'guest') return <Redirect to="/login" />;
  return children(state);
}

export const isStaff = (user: User) => user.role === 'owner' || user.role === 'employee';

/** For pages only owners and employees use. */
export function StaffOnly({ children }: { children: ReactNode }) {
  return <UserOnly>{({ user }) => (isStaff(user) ? children : <Redirect to="/" />)}</UserOnly>;
}

/** For pages that create or change invoices. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  return <UserOnly>{({ user }) => (user.role === 'owner' ? children : <Redirect to="/" />)}</UserOnly>;
}

/** Owners see all invoices, and customers their own. */
export const seesInvoices = (user: User) => user.role === 'owner' || user.role === 'customer';

export function InvoiceReaders({ children }: { children: ReactNode }) {
  return <UserOnly>{({ user }) => (seesInvoices(user) ? children : <Redirect to="/" />)}</UserOnly>;
}

/** For the login and sign-up pages, which make no sense once logged in. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { state, reload } = useSession();
  if (state.status === 'loading') return <Waiting />;
  if (state.status === 'error') return <Problem message={state.message} retry={reload} />;
  if (state.status === 'user') return <Redirect to="/" />;
  return children;
}
