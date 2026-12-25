'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';

export function ResetForm() {
  const router = useRouter();
  const { logout } = useSession();
  // null until the address bar has been read; '' if it held no token.
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (found) {
        // Keep the token out of the address bar and the browser history.
        window.history.replaceState(null, '', window.location.pathname);
        setToken(found);
      } else {
        setToken((current) => current ?? '');
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const form = useForm(async (v) => {
    await api.resetPassword({ token: token ?? '', password: v.password ?? '' });
    // The change ended this person's sessions. If this fails, the password is
    // still changed, so carry on to the login page.
    await logout().catch(() => {});
    router.replace('/login?reset=1');
  });

  if (token === null) return null;

  const unusable = token === '' || form.code === 'INVALID_RESET_TOKEN';
  return (
    <>
      <h1 className="mb-6 text-4xl">Choose a new password</h1>
      {unusable ? (
        <>
          <FormError>This reset link is invalid, expired, or already used.</FormError>
          <p className="mt-6">
            <Link href="/forgot-password" className={linkClass}>
              Get a new link
            </Link>
          </p>
        </>
      ) : (
        <form method="post" onSubmit={form.onSubmit} className="space-y-5">
          <FormError>{form.message}</FormError>
          <Field
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            hint="At least 8 characters"
            error={form.fields.password}
          />
          <Button pending={form.pending}>Change password</Button>
        </form>
      )}
    </>
  );
}
