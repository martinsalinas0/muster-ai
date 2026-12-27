'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { GuestOnly } from '@/components/gate';
import { Button, Field, FormError, Select, TextArea, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { readAccessRequest, teamSizeNames } from '@/lib/company-requests';
import { messageFor } from '@/lib/messages';
import { PLANS, type PlanId } from '@/lib/plans';
import { useForm } from '@/lib/use-form';

/** A company asks to use Muster. Whoever runs it answers with an invitation. */
export function AccessForm({ plan }: { plan: PlanId | '' }) {
  const element = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const [sent, setSent] = useState(false);
  const { pending, onSubmit, message, fields } = useForm(
    async (values) => {
      const read = readAccessRequest(values);
      if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
      await api.requestAccess(read.body);
      setSent(true);
    },
    {
      message: (err) =>
        err instanceof ApiError && err.code === 'RATE_LIMITED'
          ? 'Too many requests were sent. Try again later.'
          : messageFor(err),
    },
  );

  useEffect(() => {
    if (sent) done.current?.focus();
    else if (!pending) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [pending, sent]);

  return (
    <GuestOnly>
      {sent ? (
        <>
          <h1 ref={done} tabIndex={-1} className="text-4xl outline-none">
            Request sent
          </h1>
          <p className="mt-3 text-lg">
            We will be in touch. Once your company is approved, you get an email with a link to set it up.
          </p>
        </>
      ) : (
        <>
          <h1 className="mb-2 text-4xl">Request access</h1>
          <p className="mb-6 text-stone-600">
            Tell us about your company. Once it is approved, you get an email with a link to set it up.
          </p>
          <form ref={element} method="post" onSubmit={onSubmit} noValidate className="space-y-5">
            <Field
              label="Company name"
              name="companyName"
              autoComplete="organization"
              maxLength={200}
              error={fields.companyName}
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Your first name"
                name="firstName"
                autoComplete="given-name"
                maxLength={100}
                error={fields.firstName}
              />
              <Field
                label="Your last name"
                name="lastName"
                autoComplete="family-name"
                maxLength={100}
                error={fields.lastName}
              />
            </div>
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              hint="You will log in with this email."
              error={fields.email}
            />
            <Field
              label="Phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              maxLength={50}
              hint="Optional."
              error={fields.phone}
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Type of work"
                name="trade"
                maxLength={100}
                hint="Optional. For example: plumbing."
                error={fields.trade}
              />
              <Select label="Company size" name="teamSize" defaultValue="" hint="Optional." error={fields.teamSize}>
                <option value="">Choose</option>
                {Object.entries(teamSizeNames).map(([size, name]) => (
                  <option key={size} value={size}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
            <Select label="Plan" name="plan" defaultValue={plan} error={fields.plan}>
              <option value="">Not sure yet</option>
              {PLANS.map(({ id, name, price }) => (
                <option key={id} value={id}>
                  {name}, ${price} a month
                </option>
              ))}
            </Select>
            <TextArea
              label="Anything else?"
              name="message"
              rows={4}
              maxLength={2000}
              hint="Optional."
              error={fields.message}
            />
            {/* A trap for programs that fill in every field. People never see it. */}
            <div aria-hidden="true" className="hidden">
              <label>
                Leave this empty
                <input name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            <FormError>{message}</FormError>
            <Button pending={pending}>Send request</Button>
          </form>
        </>
      )}
      <p className="mt-6">
        <Link href="/muster" className={linkClass}>
          Read about Muster
        </Link>
      </p>
      <p className="mt-3">
        Already have a login?{' '}
        <Link href="/login" className={linkClass}>
          Log in
        </Link>
      </p>
    </GuestOnly>
  );
}
