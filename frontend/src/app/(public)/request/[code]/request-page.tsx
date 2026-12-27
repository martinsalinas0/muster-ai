'use client';

import { useEffect, useRef, useState } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { Logo } from '@/components/company-lines';
import { PhoneLink } from '@/components/phone-link';
import { Button, Field, FormError } from '@/components/ui';
import { WorkFields } from '@/components/work-fields';
import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';
import { readPublicRequest, type RequestForm } from '@/lib/work-requests';

const load = (code: string) => api.requestForm<RequestForm>(code);

/** The form behind a company's public link. */
export function RequestPage({ code }: { code: string }) {
  const { data, error, reload } = useLoad<RequestForm>(code, load);
  if (error?.status === 404 || error?.status === 400) {
    return (
      <>
        <h1 className="text-4xl">This link does not work</h1>
        <p className="mt-3 max-w-prose text-lg">
          The company may have replaced it or turned it off. Contact them to ask for work.
        </p>
      </>
    );
  }
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  return <Form code={code} company={data} />;
}

function Form({ code, company }: { code: string; company: RequestForm }) {
  const element = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const [sent, setSent] = useState(false);
  const form = useForm(
    async (values) => {
      const read = readPublicRequest(values);
      if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
      await api.sendRequest(code, read.body);
      setSent(true);
    },
    {
      message: (err) =>
        err instanceof ApiError && err.code === 'RATE_LIMITED'
          ? 'Too many requests were sent. Try again later, or contact the company directly.'
          : messageFor(err),
    },
  );

  useEffect(() => {
    if (sent) done.current?.focus();
    else if (!form.pending) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form.pending, sent]);

  const logo = <Logo company={{ ...company, address: null, email: null }} />;

  if (sent) {
    return (
      <>
        {logo}
        <h1 ref={done} tabIndex={-1} className="text-4xl outline-none">
          Request sent
        </h1>
        <p className="mt-3 max-w-prose text-lg">{company.name} has your request and will contact you.</p>
      </>
    );
  }

  const { fields } = form;
  return (
    <div className="max-w-3xl">
      {logo}
      <h1 className="text-4xl break-words">Request work from {company.name}</h1>
      <p className="mt-2 mb-6 text-lg text-stone-600">
        Tell them what you need and they will contact you.
        {company.phone && (
          <>
            {' '}
            Or call <PhoneLink phone={company.phone} />.
          </>
        )}
      </p>
      <form ref={element} method="post" onSubmit={form.onSubmit} noValidate className="space-y-5">
        <WorkFields errors={fields} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="First name" name="firstName" autoComplete="given-name" maxLength={100} error={fields.firstName} />
          <Field label="Last name" name="lastName" autoComplete="family-name" maxLength={100} error={fields.lastName} />
          <div className="sm:col-span-2">
            <Field
              label="Business name"
              name="businessName"
              autoComplete="organization"
              maxLength={200}
              hint="Only if the work is for a business."
              error={fields.businessName}
            />
          </div>
          <Field
            label="Phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={50}
            hint="A phone number or an email is enough."
            error={fields.phone}
          />
          <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} error={fields.email} />
          <Field label="Address" name="addressLine1" autoComplete="address-line1" maxLength={200} error={fields.addressLine1} />
          <Field label="Apartment or suite" name="addressLine2" autoComplete="address-line2" maxLength={200} error={fields.addressLine2} />
          <Field label="City" name="city" autoComplete="address-level2" maxLength={100} error={fields.city} />
          <div className="grid grid-cols-2 gap-5">
            <Field label="State" name="state" autoComplete="address-level1" maxLength={100} error={fields.state} />
            <Field label="ZIP" name="postalCode" autoComplete="postal-code" maxLength={20} error={fields.postalCode} />
          </div>
        </div>
        {/* A trap for programs that fill in every field. People never see it. */}
        <div aria-hidden="true" className="hidden">
          <label>
            Leave this empty
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <FormError>{form.message}</FormError>
        <Button pending={form.pending}>Send request</Button>
      </form>
    </div>
  );
}
