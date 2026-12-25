'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Field, FormError, Notice, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import { useForm } from '@/lib/use-form';

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const form = useForm(async (v) => {
    await api.forgotPassword(v.email ?? '');
    setSent(true);
  });
  return (
    <>
      <h1 className="mb-6 text-4xl">Forgot your password?</h1>
      {sent ? (
        // Must not reveal whether the address has a login.
        <Notice>
          <p>If that email has a login, a reset link is on its way. It works once, for 1 hour.</p>
          <p className="mt-2">Nothing after a few minutes? Check your spam folder.</p>
        </Notice>
      ) : (
        <form method="post" onSubmit={form.onSubmit} className="space-y-5">
          <p className="text-stone-600">Enter your login email and we will send you a link to choose a new password.</p>
          <FormError>{form.message}</FormError>
          <Field label="Email" name="email" type="email" autoComplete="username" required error={form.fields.email} />
          <Button pending={form.pending}>Send reset link</Button>
        </form>
      )}
      <p className="mt-6">
        <Link href="/login" className={linkClass}>
          Back to log in
        </Link>
      </p>
    </>
  );
}
