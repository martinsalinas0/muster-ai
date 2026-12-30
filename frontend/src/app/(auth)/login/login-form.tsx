'use client';

import Link from 'next/link';
import { GuestOnly } from '@/components/gate';
import { Button, Field, FormError, Notice, linkClass } from '@/components/ui';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';

const CHANGED = {
  password: 'Your password was changed. Log in with the new one.',
  email: 'Your login email was changed. Log in with the new one.',
};

export function LoginForm({ changed }: { changed: keyof typeof CHANGED | null }) {
  const { login } = useSession();
  const form = useForm((v) => login({ email: v.email ?? '', password: v.password ?? '' }));
  return (
    <GuestOnly>
      <h1 className="mb-6 text-4xl">Log in</h1>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        {changed && !form.message && <Notice>{CHANGED[changed]}</Notice>}
        <FormError>{form.message}</FormError>
        <Field label="Email" name="email" type="email" autoComplete="username" required error={form.fields.email} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={form.fields.password}
        />
        <Button pending={form.pending}>Log in</Button>
      </form>
      <p className="mt-6">
        <Link href="/forgot-password" className={linkClass}>
          Forgot your password?
        </Link>
      </p>
      <p className="mt-3">
        New to Muster?{' '}
        <Link href="/request-access" className={linkClass}>
          Request access
        </Link>{' '}
        or{' '}
        <Link href="/muster" className={linkClass}>
          read about it
        </Link>
      </p>
    </GuestOnly>
  );
}
