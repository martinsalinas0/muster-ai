'use client';

import Link from 'next/link';
import { GuestOnly, Problem, Waiting } from '@/components/gate';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import type { Invitation } from '@/lib/company-requests';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { useLinkToken } from '@/lib/use-link-token';
import { useLoad } from '@/lib/use-load';

const open = (token: string) => api.openInvitation<Invitation>(token);

/** Sets up a company from the link in an invitation. */
export function SignupForm() {
  const token = useLinkToken();
  return (
    <GuestOnly>
      {token === null ? <Waiting /> : token === '' ? <NoInvitation /> : <WithInvitation key={token} token={token} />}
    </GuestOnly>
  );
}

function NoInvitation({ broken }: { broken?: boolean }) {
  return (
    <>
      <h1 className="text-4xl">{broken ? 'This invitation does not work' : 'You need an invitation'}</h1>
      <p className="mt-3 text-lg">
        {broken
          ? 'It may have expired, been replaced by a newer one, or already been used.'
          : 'Companies join Muster by invitation. Ask for access, and you get a link by email once you are approved.'}
      </p>
      <p className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
        <Link href="/login" className={linkClass}>
          Log in
        </Link>
        <Link href="/request-access" className={linkClass}>
          Request access
        </Link>
      </p>
    </>
  );
}

function WithInvitation({ token }: { token: string }) {
  const { data, error, reload } = useLoad<Invitation>(token, open);
  if (error?.status === 400) return <NoInvitation broken />;
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  return <Form token={token} invitation={data} />;
}

function Form({ token, invitation }: { token: string; invitation: Invitation }) {
  const { register } = useSession();
  const form = useForm((v) =>
    register({
      token,
      companyName: v.companyName ?? '',
      firstName: v.firstName ?? '',
      lastName: v.lastName ?? '',
      password: v.password ?? '',
    }),
  );
  if (form.code === 'INVALID_INVITATION') return <NoInvitation broken />;
  return (
    <>
      <h1 className="mb-2 text-4xl">Set up your company</h1>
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
          defaultValue={invitation.companyName ?? ''}
          error={form.fields.companyName}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Your first name"
            name="firstName"
            autoComplete="given-name"
            maxLength={100}
            required
            defaultValue={invitation.firstName ?? ''}
            error={form.fields.firstName}
          />
          <Field
            label="Your last name"
            name="lastName"
            autoComplete="family-name"
            maxLength={100}
            required
            defaultValue={invitation.lastName ?? ''}
            error={form.fields.lastName}
          />
        </div>
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          readOnly
          value={invitation.email}
          hint="The invitation was sent here, and you will log in with it. You can change it later."
        />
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
    </>
  );
}
