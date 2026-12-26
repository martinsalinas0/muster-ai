'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { Button, Field, FormError } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { KINDS, type Kind, type Person } from '@/lib/people';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';
import { LoginFields } from '../login-fields';

interface Props {
  kind: Kind;
  person: Person;
  onChanged: (person: Person) => void;
}

/** What an owner may do with a person's login. */
export function PersonLogin(props: Props) {
  const { person } = props;
  const status = useRef<HTMLParagraphElement>(null);
  const [message, setMessage] = useState('');

  function done(text: string) {
    setMessage(text);
    if (text) status.current?.focus();
  }

  return (
    <section aria-labelledby="login" className="mt-10 max-w-3xl space-y-4 border-t-2 border-stone-200 pt-6">
      <h2 id="login" className="text-2xl">
        Login
      </h2>
      <p ref={status} tabIndex={-1} role="status" className="font-semibold outline-none empty:hidden">
        {message}
      </p>
      {person.userId ? (
        <Tools {...props} userId={person.userId} onDone={done} />
      ) : (
        <GiveLogin {...props} onDone={done} />
      )}
    </section>
  );
}

type Done = { onDone: (message: string) => void };

function GiveLogin({ kind, person, onChanged, onDone }: Props & Done) {
  const { one } = KINDS[kind];
  const [open, setOpen] = useState(false);

  if (person.isActive === false) return <p>They have no login. Reactivate them to give them one.</p>;
  return (
    <>
      <p>This {one} has no login.</p>
      {open ? (
        <SmallForm
          submit="Give login"
          onCancel={() => setOpen(false)}
          onSubmit={async ({ email, password }) => {
            onChanged(await api.request<Person>('POST', `/${kind}/${person.id}/login`, { email, password }));
            onDone('They can now log in');
          }}
        >
          {(errors) => <LoginFields defaultEmail={person.email ?? undefined} errors={errors} />}
        </SmallForm>
      ) : (
        <Button kind="secondary" inline onClick={() => setOpen(true)}>
          Give them a login
        </Button>
      )}
    </>
  );
}

function Tools({ kind, person, userId, onChanged, onDone }: Props & Done & { userId: string }) {
  const path = `/users/${userId}`;
  const { data: login, error: failed, reload } = useLoad<{ email: string }>(path);
  const [open, setOpen] = useState<'email' | 'password' | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (failed) return <Problem message={messageFor(failed)} retry={reload} />;
  if (!login) return <Waiting />;

  function show(what: 'email' | 'password') {
    onDone('');
    setError(null);
    setOpen(what);
  }

  function finish(message: string) {
    setOpen(null);
    onDone(message);
  }

  async function sendLink() {
    setSending(true);
    setOpen(null);
    setError(null);
    onDone('');
    try {
      await api.request('POST', `${path}/reset-link`);
      onDone('Reset link sent. It works for 1 hour.');
    } catch (err) {
      const limited = err instanceof ApiError && err.code === 'RATE_LIMITED';
      setError(limited ? 'They already got 3 links in the last hour. Try again later.' : messageFor(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <p className="break-words">
        They log in with <strong>{login.email}</strong>.
        {person.isActive === false && ' They cannot log in while deactivated.'}
      </p>
      <div className="flex flex-wrap gap-3">
        {person.isActive !== false && (
          <Button kind="secondary" inline pending={sending} onClick={sendLink}>
            Send reset link
          </Button>
        )}
        <Button kind="secondary" inline onClick={() => show('email')}>
          Change login email
        </Button>
        <Button kind="secondary" inline onClick={() => show('password')}>
          Set new password
        </Button>
      </div>
      <FormError>{error}</FormError>
      {open === 'email' && (
        <SmallForm
          key="email"
          submit="Change email"
          onCancel={() => setOpen(null)}
          onSubmit={async ({ email }) => {
            const saved = await api.request<{ email: string }>('PATCH', `${path}/email`, { email });
            // An employee's login email is also their contact email.
            if (kind === 'employees') onChanged({ ...person, email: saved.email });
            reload();
            finish('Login email changed');
          }}
        >
          {(errors) => (
            <Field
              label="New login email"
              name="email"
              type="email"
              maxLength={254}
              required
              autoFocus
              autoComplete="off"
              defaultValue={login.email}
              hint="They are logged out everywhere, and told at the old address."
              error={errors.email}
            />
          )}
        </SmallForm>
      )}
      {open === 'password' && (
        <SmallForm
          key="password"
          submit="Set password"
          onCancel={() => setOpen(null)}
          onSubmit={async ({ password }) => {
            await api.request('PUT', `${path}/password`, { password });
            finish('Password changed');
          }}
        >
          {(errors) => (
            <Field
              label="New password"
              name="password"
              type="password"
              minLength={8}
              required
              autoFocus
              autoComplete="new-password"
              hint="At least 8 characters. They are logged out everywhere and told that it changed, but not what it is."
              error={errors.password}
            />
          )}
        </SmallForm>
      )}
    </>
  );
}

interface SmallFormProps {
  submit: string;
  onSubmit: (values: { email: string; password: string }) => Promise<void>;
  onCancel: () => void;
  children: (errors: { email?: string; password?: string }) => ReactNode;
}

function SmallForm({ submit, onSubmit, onCancel, children }: SmallFormProps) {
  const form = useForm((v) => onSubmit({ email: v.email ?? '', password: v.password ?? '' }));
  return (
    <form method="post" onSubmit={form.onSubmit} className="space-y-4 border-l-4 border-stone-300 pl-4">
      {children(form.fields)}
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          {submit}
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
