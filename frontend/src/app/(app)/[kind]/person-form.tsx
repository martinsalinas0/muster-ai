'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Redirect, UserOnly } from '@/components/gate';
import { Button, Checkbox, Field, FormError, TextArea, buttonClass } from '@/components/ui';
import { WithRecord } from '@/components/with-record';
import { api } from '@/lib/api';
import { KINDS, canAdd, canManage, readPersonForm, type Kind, type Person } from '@/lib/people';
import { useForm } from '@/lib/use-form';
import { LoginFields } from './login-fields';

/** The page to add someone, or, with an id, to edit them. */
export function PersonFormPage({ kind, id }: { kind: Kind; id?: string }) {
  const { one, title } = KINDS[kind];
  return (
    <UserOnly>
      {({ user }) => {
        if (!(id ? canManage(user, kind) : canAdd(user))) return <Redirect to={id ? `/${kind}/${id}` : `/${kind}`} />;
        if (!id) return <PersonForm kind={kind} />;
        return (
          <WithRecord<Person>
            path={`/${kind}/${encodeURIComponent(id)}`}
            missing={`This ${one} was not found`}
            back={{ href: `/${kind}`, label: `All ${title.toLowerCase()}` }}
          >
            {(person) => <PersonForm kind={kind} person={person} />}
          </WithRecord>
        );
      }}
    </UserOnly>
  );
}

function PersonForm({ kind, person }: { kind: Kind; person?: Person }) {
  const router = useRouter();
  const { one, fields } = KINDS[kind];
  const [withLogin, setWithLogin] = useState(false);
  // Stays true while the next page opens, so no one is added twice.
  const [saved, setSaved] = useState(false);

  const form = useForm(async (values) => {
    if (saved) return;
    const body = readPersonForm(kind, values, person);
    let id = person?.id;
    if (!person) id = (await api.request<Person>('POST', `/${kind}`, body)).id;
    else if (Object.keys(body).length > 0) await api.request('PATCH', `/${kind}/${person.id}`, body);
    setSaved(true);
    router.replace(`/${kind}/${id}`);
  });

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-4xl">{person ? `Edit ${one}` : `New ${one}`}</h1>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          {fields.map(({ name, label, type, maxLength, required, hint }) =>
            name === 'notes' ? (
              <div key={name} className="sm:col-span-2">
                <TextArea
                  label={label}
                  name={name}
                  rows={4}
                  maxLength={maxLength}
                  defaultValue={person?.notes ?? ''}
                  hint={`Only your company sees these, never the ${one}.`}
                  error={form.fields[name]}
                />
              </div>
            ) : (
              <div key={name} className={name === 'businessName' ? 'sm:col-span-2' : undefined}>
                <Field
                  label={label}
                  name={name}
                  type={type}
                  maxLength={maxLength}
                  required={required}
                  autoComplete="off"
                  defaultValue={person?.[name] ?? ''}
                  hint={name === 'email' && person?.userId ? 'Changing this does not change their login email.' : hint}
                  error={form.fields[name]}
                />
              </div>
            ),
          )}
        </div>
        {!person && (
          <div role="group" aria-labelledby="login" className="space-y-4 border-t-2 border-stone-200 pt-5">
            <h2 id="login" className="text-2xl">
              Login
            </h2>
            {kind === 'employees' ? (
              <LoginFields prefix="account." errors={{ email: form.fields.email, password: form.fields.password }} />
            ) : (
              <>
                <Checkbox
                  label={`Give this ${one} a login`}
                  name="hasLogin"
                  checked={withLogin}
                  onChange={(e) => setWithLogin(e.target.checked)}
                />
                {withLogin && (
                  <LoginFields
                    prefix="account."
                    errors={{ email: form.fields['account.email'], password: form.fields['account.password'] }}
                  />
                )}
              </>
            )}
          </div>
        )}
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{person ? 'Save changes' : `Add ${one}`}</Button>
          <Link href={person ? `/${kind}/${person.id}` : `/${kind}`} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
