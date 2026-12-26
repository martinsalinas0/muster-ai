'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Button, FormError } from '@/components/ui';
import { useForm } from '@/lib/use-form';

interface SectionProps {
  title: string;
  submit: string;
  /** Shown once saved. */
  saved: string;
  /** Empty the fields once saved. */
  clear?: boolean;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  children: (errors: Record<string, string>) => ReactNode;
}

/** One setting with its own form and button. */
export function Section({ title, submit, saved, clear, onSubmit, children }: SectionProps) {
  const [done, setDone] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const form = useForm(async (values) => {
    setDone(false);
    await onSubmit(values);
    if (clear) formRef.current?.reset();
    setDone(true);
  });
  return (
    <section className="mt-8 border-t-2 border-stone-200 pt-6">
      <h2 className="text-2xl">{title}</h2>
      <form ref={formRef} method="post" onSubmit={form.onSubmit} className="mt-4 space-y-4">
        {children(form.fields)}
        <FormError>{form.message}</FormError>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button inline pending={form.pending}>
            {submit}
          </Button>
          <p role="status" className="font-semibold">
            {done && !form.pending && !form.message ? saved : ''}
          </p>
        </div>
      </form>
    </section>
  );
}
