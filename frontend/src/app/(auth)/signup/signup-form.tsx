'use client';

import Link from 'next/link';
import { GuestOnly } from '@/components/gate';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';

export function SignupForm() {
  const { register } = useSession();
  const form = useForm((v) =>
    register({
      companyName: v.companyName ?? '',
      firstName: v.firstName ?? '',
      lastName: v.lastName ?? '',
      email: v.email ?? '',
      password: v.password ?? '',
    }),
  );
  return (
    <GuestOnly>
      <h1 className="mb-2 text-4xl">Sign up your company</h1>
      <p className="mb-6 text-stone-600">
        You will be the owner. Employees, contractors, and customers get their login from you.
      </p>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        <FormError>{form.message}</FormError>
        <Field
          label="Company name"
          name="companyName"
          autoComplete="organization"
          maxLength={200}
          required
          error={form.fields.companyName}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Your first name"
            name="firstName"
            autoComplete="given-name"
            maxLength={100}
            required
            error={form.fields.firstName}
          />
          <Field
            label="Your last name"
            name="lastName"
            autoComplete="family-name"
            maxLength={100}
            required
            error={form.fields.lastName}
          />
        </div>
        <Field label="Email" name="email" type="email" autoComplete="username" required error={form.fields.email} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          hint="At least 8 characters"
          error={form.fields.password}
        />
        <Button pending={form.pending}>Create company</Button>
      </form>
      <p className="mt-6">
        Already have a login?{' '}
        <Link href="/login" className={linkClass}>
          Log in
        </Link>
      </p>
    </GuestOnly>
  );
}
