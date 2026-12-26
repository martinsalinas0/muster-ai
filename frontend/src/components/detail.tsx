import type { ReactNode } from 'react';

/** One labelled fact inside a `<dl>`. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-stone-600">{label}</dt>
      <dd className="text-lg font-semibold break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

/** Stands in for a missing value. */
export const None = ({ children }: { children: ReactNode }) => (
  <span className="font-normal text-stone-600">{children}</span>
);
