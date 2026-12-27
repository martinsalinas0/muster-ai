'use client';

import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { buttonClass, focus, linkClass, type ButtonKind } from './classes';

export { buttonClass, linkClass };

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  pending?: boolean;
  kind?: ButtonKind;
  /** Only as wide as its text, instead of the full width. */
  inline?: boolean;
}

export function Button({ pending, kind, inline, children, ...props }: ButtonProps) {
  return (
    <button {...props} disabled={pending || props.disabled} className={`${buttonClass(kind)} ${inline ? '' : 'w-full'}`}>
      {pending ? 'One moment...' : children}
    </button>
  );
}

export const controlClass = (error?: string) =>
  `w-full rounded-sm border-2 bg-white px-3 py-2.5 text-base outline-none focus:border-charcoal ${
    error ? 'border-red-700' : 'border-stone-400'
  }`;

/** A small text button inside the right edge of a field. */
export const innerButtonClass = `absolute inset-y-0 right-0 cursor-pointer px-3 text-sm font-semibold text-stone-700 hover:text-charcoal ${focus}`;

interface FrameProps {
  label: string;
  hint?: string;
  error?: string;
}

/** The label above a control and the note below it, which has the id `<id>-note`. */
export function FieldFrame({ id, label, hint, error, children }: FrameProps & { id: string; children: ReactNode }) {
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      {children}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'font-medium text-red-700' : 'text-stone-600'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

const describe = (id: string, { hint, error }: Omit<FrameProps, 'label'>) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': (error ?? hint) ? `${id}-note` : undefined,
});

export function Field({
  label,
  hint,
  error,
  type = 'text',
  ...props
}: FrameProps & InputHTMLAttributes<HTMLInputElement> & { name: string }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          {...props}
          {...describe(id, { hint, error })}
          type={isPassword && shown ? 'text' : type}
          className={`${controlClass(error)} ${isPassword ? 'pr-18' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            className={innerButtonClass}
          >
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
    </FieldFrame>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ...props
}: FrameProps & TextareaHTMLAttributes<HTMLTextAreaElement> & { name: string }) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <textarea {...props} {...describe(id, { hint, error })} className={`block ${controlClass(error)}`} />
    </FieldFrame>
  );
}

export function Select({ label, hint, error, ...props }: FrameProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <select {...props} {...describe(id, { hint, error })} className={`h-12 ${controlClass(error)}`} />
    </FieldFrame>
  );
}

export function Checkbox({
  label,
  hint,
  ...props
}: Omit<FrameProps, 'error'> & InputHTMLAttributes<HTMLInputElement> & { name: string }) {
  const id = useId();
  return (
    <div>
      <label className="flex cursor-pointer items-center gap-2.5 py-1.5 font-semibold">
        <input
          {...props}
          {...describe(id, { hint })}
          type="checkbox"
          className={`size-5 shrink-0 cursor-pointer accent-charcoal ${focus}`}
        />
        {label}
      </label>
      {hint && (
        <p id={`${id}-note`} className="text-sm text-stone-600">
          {hint}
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
