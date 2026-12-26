'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from './api';
import { messageFor } from './messages';

/** Runs a form's submit, blocking double submits and collecting its errors. */
export function useForm(
  submit: (values: Record<string, string>) => Promise<void>,
  options: { message?: (err: unknown) => string } = {},
) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values: Record<string, string> = {};
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string') values[key] = value;
    }
    setPending(true);
    setError(null);
    try {
      await submit(values);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }

  return {
    pending,
    onSubmit,
    code: error instanceof ApiError ? error.code : null,
    message: error ? (options.message ?? messageFor)(error) : null,
    fields: error instanceof ApiError ? error.fields : {},
  };
}
