'use client';

import { useRef, useState, type ReactNode } from 'react';
import { UserOnly } from '@/components/gate';
import { Button, Field, FormError } from '@/components/ui';
import { api, type Company, type User } from '@/lib/api';
import { useForm } from '@/lib/use-form';
import { useSession } from '@/lib/session';

export function Account() {
  return <UserOnly>{({ user, company }) => <Settings user={user} company={company} />}</UserOnly>;
}

function Settings({ user, company }: { user: User; company: Company }) {
  const { update } = useSession();
  const isOwner = user.role === 'owner';

  return (
    <div className="max-w-xl">
      <h1 className="text-4xl">Account</h1>
      {!isOwner && (
        <p className="mt-4 text-lg break-words">
          You are <strong>{user.name}</strong> at <strong>{company.name}</strong>. To correct your name, ask the owner.
        </p>
      )}
      {isOwner && (
        <>
          <Section
            title="Your name"
            submit="Save name"
            saved="Name saved"
            onSubmit={async ({ name = '' }) => update({ user: await api.request<User>('PATCH', '/auth/me', { name }) })}
          >
            {(errors) => (
              <Field
                label="Name"
                name="name"
                autoComplete="name"
                maxLength={200}
                required
                defaultValue={user.name}
                hint="Notes you already wrote keep the name they were written under."
                error={errors.name}
              />
            )}
          </Section>
          <Section
            title="Company"
            submit="Save company name"
            saved="Company name saved"
            onSubmit={async ({ name = '' }) =>
              update({ company: await api.request<Company>('PATCH', '/auth/company', { name }) })
            }
          >
            {(errors) => (
              <Field
                label="Company name"
                name="name"
                autoComplete="organization"
                maxLength={200}
                required
                defaultValue={company.name}
                hint="Everyone in your company sees this, customers and contractors too."
                error={errors.name}
              />
            )}
          </Section>
        </>
      )}
      <Section
        title="Login email"
        submit="Change email"
        saved="Login email changed"
        clear
        onSubmit={async ({ email = '', currentPassword = '' }) =>
          update({ user: await api.changeEmail({ email, currentPassword }) })
        }
      >
        {(errors) => (
          <>
            <p className="break-words">
              You log in with <strong>{user.email}</strong>.
            </p>
            <Field
              label="New login email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              hint="Check it carefully: it works at once. Your other devices are logged out."
              error={errors.email}
            />
            <CurrentPassword error={errors.currentPassword} />
          </>
        )}
      </Section>
      <Section
        title="Password"
        submit="Change password"
        saved="Password changed"
        clear
        onSubmit={async ({ newPassword = '', currentPassword = '' }) => {
          await api.changePassword({ newPassword, currentPassword });
        }}
      >
        {(errors) => (
          <>
            {/* Tells password managers which login this is. */}
            <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
            <CurrentPassword error={errors.currentPassword} />
            <Field
              label="New password"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              hint="At least 8 characters. Your other devices are logged out."
              error={errors.newPassword}
            />
          </>
        )}
      </Section>
    </div>
  );
}

function CurrentPassword({ error }: { error?: string }) {
  return (
    <Field
      label="Current password"
      name="currentPassword"
      type="password"
      autoComplete="current-password"
      required
      error={error}
    />
  );
}

interface SectionProps {
  title: string;
  submit: string;
  /** Shown once saved. */
  saved: string;
  /** Empty the fields once saved. */
  clear?: boolean;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  children: (errors: Record<string, string>) => ReactNode;
}

/** One setting with its own form and button. */
function Section({ title, submit, saved, clear, onSubmit, children }: SectionProps) {
  const [done, setDone] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const form = useForm(async (values) => {
    setDone(false);
    await onSubmit(values);
    if (clear) formRef.current?.reset();
    setDone(true);
  });
  return (
    <section className="mt-8 border-t-2 border-stone-200 pt-6">
      <h2 className="text-2xl">{title}</h2>
      <form ref={formRef} method="post" onSubmit={form.onSubmit} className="mt-4 space-y-4">
        {children(form.fields)}
        <FormError>{form.message}</FormError>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button inline pending={form.pending}>
            {submit}
          </Button>
          <p role="status" className="font-semibold">
            {done && !form.pending && !form.message ? saved : ''}
          </p>
        </div>
      </form>
    </section>
  );
}
