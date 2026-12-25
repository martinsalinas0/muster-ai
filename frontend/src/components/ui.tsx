'use client';

import { useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';

const focus = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700';

export function Button({ pending, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean }) {
  return (
    <button
      {...props}
      disabled={pending || props.disabled}
      className={`w-full cursor-pointer rounded-sm bg-brand px-5 py-3 text-lg font-semibold text-charcoal hover:bg-brand-dark disabled:cursor-default disabled:opacity-60 ${focus}`}
    >
      {pending ? 'One moment...' : children}
    </button>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  hint?: string;
  error?: string;
}

export function Field({ label, hint, error, type = 'text', ...props }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          {...props}
          id={id}
          type={isPassword && shown ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          className={`w-full rounded-sm border-2 bg-white px-3 py-2.5 text-base outline-none focus:border-charcoal ${
            error ? 'border-red-700' : 'border-stone-400'
          } ${isPassword ? 'pr-18' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            className={`absolute inset-y-0 right-0 cursor-pointer px-3 text-sm font-semibold text-stone-700 hover:text-charcoal ${focus}`}
          >
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'font-medium text-red-700' : 'text-stone-600'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <div role="alert">
      {children && <p className="border-l-4 border-red-700 bg-red-50 px-4 py-3 font-medium text-red-900">{children}</p>}
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="border-l-4 border-brand bg-orange-50 px-4 py-3">
      {children}
    </div>
  );
}

export const linkClass = `font-semibold text-orange-800 underline underline-offset-3 hover:text-charcoal ${focus}`;
