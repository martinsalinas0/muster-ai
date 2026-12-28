'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { Logo } from '@/components/company-lines';
import { Button, Checkbox, Field, FormError, TextArea, buttonClass } from '@/components/ui';
import { api, type CompanyDetails, type CompanySettings as Settings } from '@/lib/api';
import { LogoError, readLogo } from '@/lib/logo';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import { Section } from './section';

const PATH = '/auth/company';

/** The company's name, and what customers see on its invoices. For owners. */
export function CompanySettings({ onNamed }: { onNamed: (name: string) => void }) {
  const { data, error, reload } = useLoad<Settings>(PATH);
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  return (
    <>
      <Section
        title="Company"
        submit="Save company"
        saved="Company saved"
        onSubmit={async ({ name = '', address = '', phone = '', email = '' }) => {
          const saved = await api.request<CompanyDetails>('PATCH', PATH, {
            name,
            address: address.replaceAll('\r\n', '\n'),
            phone,
            email,
          });
          onNamed(saved.name);
        }}
      >
        {(errors) => (
          <>
            <Field
              label="Company name"
              name="name"
              autoComplete="organization"
              maxLength={200}
              required
              defaultValue={data.name}
              hint="Everyone in your company sees this, customers and contractors too."
              error={errors.name}
            />
            <p>The rest is shown on your invoices, so customers can reach you.</p>
            <TextArea
              label="Address"
              name="address"
              rows={3}
              maxLength={300}
              defaultValue={data.address ?? ''}
              error={errors.address}
            />
            <Field label="Phone" name="phone" type="tel" maxLength={50} defaultValue={data.phone ?? ''} error={errors.phone} />
            <Field
              label="Email"
              name="email"
              type="email"
              maxLength={254}
              defaultValue={data.email ?? ''}
              hint="Not your login email, unless you want customers to see that one."
              error={errors.email}
            />
          </>
        )}
      </Section>
      <LogoSettings loaded={data} />
      <Section
        title="Emails to you"
        submit="Save"
        saved="Saved"
        onSubmit={async ({ emailAdmins }) => {
          // A checkbox is only in the form data when ticked.
          await api.request<Settings>('PATCH', PATH, { emailAdminsOnQuoteAnswer: emailAdmins !== undefined });
        }}
      >
        {() => (
          <>
            <p>You get an email at your login address when a customer accepts or declines a quote, when
              someone sends a work request, and when someone reports a problem on a job.</p>
            <Checkbox label="Email admins too" name="emailAdmins" defaultChecked={data.emailAdminsOnQuoteAnswer} />
          </>
        )}
      </Section>
    </>
  );
}

function LogoSettings({ loaded }: { loaded: CompanyDetails }) {
  const id = useId();
  const [company, setCompany] = useState(loaded);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function save(read: () => Promise<string | null>, done: string) {
    setPending(true);
    setMessage('');
    setError(null);
    try {
      setCompany(await api.request<CompanyDetails>('PATCH', PATH, { logo: await read() }));
      setMessage(done);
    } catch (err) {
      setError(err instanceof LogoError ? err.message : messageFor(err));
    } finally {
      setPending(false);
    }
  }

  function onChoose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // So that choosing the same file again still counts as a change.
    event.target.value = '';
    if (file) void save(() => readLogo(file), 'Logo saved');
  }

  return (
    <section aria-labelledby={`${id}-title`} className="mt-8 border-t-2 border-stone-200 pt-6">
      <h2 id={`${id}-title`} className="text-2xl">
        Logo
      </h2>
      <p className="mt-2 mb-4 text-stone-600">Shown at the top of your invoices. A PNG or JPEG works best.</p>
      <Logo company={company} />
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={id}
          type="file"
          accept="image/*"
          disabled={pending}
          onChange={onChoose}
          className="peer sr-only"
        />
        <label
          htmlFor={id}
          className={`${buttonClass('secondary')} peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange-700`}
        >
          {pending ? 'One moment...' : company.logo ? 'Change logo' : 'Choose logo'}
        </label>
        {company.logo && (
          <Button kind="secondary" inline disabled={pending} onClick={() => save(async () => null, 'Logo removed')}>
            Remove
          </Button>
        )}
        <p role="status" className="font-semibold">
          {message}
        </p>
      </div>
      <FormError>{error}</FormError>
    </section>
  );
}
