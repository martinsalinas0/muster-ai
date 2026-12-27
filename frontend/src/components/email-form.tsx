'use client';

import { ApiError, api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { Button, Field, FormError } from './ui';

interface Props<T> {
  /** The API address that sends it, for example `/invoices/<id>/email`. */
  path: string;
  defaultEmail: string | null;
  submit: string;
  /** Sent along with the address. */
  extra?: Record<string, string>;
  hint: string;
  onSent: (record: T, email: string) => void;
  onCancel: () => void;
}

/** Asks for an address and sends a customer their private link. */
export function EmailForm<T>({ path, defaultEmail, submit, extra, hint, onSent, onCancel }: Props<T>) {
  const form = useForm(async ({ email = '' }) => onSent(await api.request<T>('POST', path, { email, ...extra }), email.trim()), {
    message: (err) =>
      err instanceof ApiError && err.code === 'RATE_LIMITED'
        ? 'This was emailed too many times today, or your company reached its daily limit. Try again tomorrow.'
        : messageFor(err),
  });
  return (
    <form method="post" onSubmit={form.onSubmit} className="max-w-xl space-y-4 border-l-4 border-stone-300 pl-4">
      <Field
        label="Customer's email"
        name="email"
        type="email"
        maxLength={254}
        required
        autoFocus
        autoComplete="off"
        defaultValue={defaultEmail ?? ''}
        hint={hint}
        error={form.fields.email}
      />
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
