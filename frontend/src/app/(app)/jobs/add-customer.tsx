'use client';

import { useId, useLayoutEffect, useRef } from 'react';
import { Button, Field, FormError } from '@/components/ui';
import { api } from '@/lib/api';
import { BUSINESS_HINT, type Person } from '@/lib/people';
import { useForm } from '@/lib/use-form';

/** Adds a customer in a window over the page. Render it outside any form. */
export function AddCustomer({ onAdded, onClose }: { onAdded: (customer: Person) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const form = useForm(async (values) => {
    onAdded(await api.request<Person>('POST', '/customers', values));
  });

  // Closing before it is removed gives the focus back to the page.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!form.pending) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-sm border-t-4 border-brand p-6 text-charcoal backdrop:bg-black/60"
    >
      <h2 id={titleId} className="mb-5 text-3xl">
        Add a customer
      </h2>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="First name" name="firstName" maxLength={100} autoComplete="off" error={form.fields.firstName} />
          <Field label="Last name" name="lastName" maxLength={100} autoComplete="off" error={form.fields.lastName} />
        </div>
        <Field
          label="Business name"
          name="businessName"
          maxLength={200}
          autoComplete="off"
          hint={BUSINESS_HINT}
          error={form.fields.businessName}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Phone" name="phone" type="tel" maxLength={50} autoComplete="off" error={form.fields.phone} />
          <Field label="Email" name="email" type="email" maxLength={254} autoComplete="off" error={form.fields.email} />
        </div>
        <Field
          label="Address"
          name="addressLine1"
          maxLength={200}
          autoComplete="off"
          error={form.fields.addressLine1}
        />
        <Field
          label="Apartment or suite"
          name="addressLine2"
          maxLength={200}
          autoComplete="off"
          error={form.fields.addressLine2}
        />
        <div className="grid gap-5 sm:grid-cols-[2fr_1fr_1fr]">
          <Field label="City" name="city" maxLength={100} autoComplete="off" error={form.fields.city} />
          <Field label="State" name="state" maxLength={100} autoComplete="off" error={form.fields.state} />
          <Field label="ZIP" name="postalCode" maxLength={20} autoComplete="off" error={form.fields.postalCode} />
        </div>
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending}>Add customer</Button>
          <Button type="button" kind="secondary" disabled={form.pending} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </dialog>
  );
}
