'use client';

import { CompanySettings } from './company-settings';
import { Section } from './section';
import { UserOnly } from '@/components/gate';
import { Field } from '@/components/ui';
import { api, type Company, type User } from '@/lib/api';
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
          <CompanySettings onNamed={(name) => update({ company: { ...company, name } })} />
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
