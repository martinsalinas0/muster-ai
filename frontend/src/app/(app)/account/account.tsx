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
            onSubmit={async ({ firstName = '', lastName = '' }) =>
              update({ user: await api.request<User>('PATCH', '/auth/me', { firstName, lastName }) })
            }
          >
            {(errors) => (
              <>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="First name"
                    name="firstName"
                    autoComplete="given-name"
                    maxLength={100}
                    required
                    defaultValue={user.firstName ?? ''}
                    error={errors.firstName}
                  />
                  <Field
                    label="Last name"
                    name="lastName"
                    autoComplete="family-name"
                    maxLength={100}
                    required
                    defaultValue={user.lastName ?? ''}
                    error={errors.lastName}
                  />
                </div>
                <p className="text-stone-600">Notes you already wrote keep the name they were written under.</p>
              </>
            )}
          </Section>
          <CompanySettings onNamed={(name) => update({ company: { ...company, name } })} />
        </>
      )}
      <Section
        title="Login email"
        submit="Send link"
        saved="Link sent. Open it from your new email to finish."
        clear
        onSubmit={async ({ email = '', currentPassword = '' }) => {
          await api.changeEmail({ email, currentPassword });
        }}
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
              hint="We send a link there. Your login stays the same until you open it, and then you log in again."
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
