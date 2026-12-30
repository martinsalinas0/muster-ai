'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { useHiddenToken } from '@/lib/use-link-token';

/** Makes a new address the login email, from the link that was sent to it. */
export function ConfirmForm() {
  const router = useRouter();
  const { logout } = useSession();
  const token = useHiddenToken();

  const form = useForm(async (v) => {
    await api.confirmEmail({ token: token ?? '', password: v.password ?? '' });
    // The change ended this person's sessions. If this fails, the email is
    // still changed, so carry on to the login page.
    await logout().catch(() => {});
    router.replace('/login?confirmed=1');
  });

  if (token === null) return null;

  if (token === '' || form.code === 'INVALID_EMAIL_LINK') {
    return (
      <>
        <h1 className="mb-6 text-4xl">Confirm your login email</h1>
        <FormError>This link is invalid, expired, or already used.</FormError>
        <p className="mt-6">
          Your login email has not changed.{' '}
          <Link href="/account" className={linkClass}>
            Go to your account
          </Link>{' '}
          to get a new link.
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-2 text-4xl">Confirm your login email</h1>
      <p className="mb-6 text-stone-600">
        Enter your Muster password to log in with this email address from now on. You are logged out everywhere, and then
        log in with it.
      </p>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        <FormError>{form.message}</FormError>
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={form.fields.password}
        />
        <Button pending={form.pending}>Confirm email</Button>
      </form>
    </>
  );
}
