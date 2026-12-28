'use client';

import { useState, type ReactNode } from 'react';
import { DateRange } from '@/components/date-range';
import { rangeOf, rangeProblem, type Range } from '@/lib/exports';

/** A report about a period, which starts as this year. */
export function RangedReport({ title, about, children }: { title: string; about: string; children: (range: Range) => ReactNode }) {
  const [range, setRange] = useState(() => rangeOf('this-year'));
  // Half-typed dates keep the last report on the page.
  const [shown, setShown] = useState(range);

  function change(next: Range) {
    setRange(next);
    if (!rangeProblem(next)) setShown(next);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">{title}</h1>
      <p className="mt-2 text-stone-600">{about}</p>
      <DateRange range={range} onChange={change} />
      {children(shown)}
    </div>
  );
}

/** The numbers at the top of a report. */
export function Figures({ children }: { children: ReactNode }) {
  return <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 tabular-nums sm:grid-cols-4">{children}</dl>;
}

export function Rows({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-2xl">{title}</h2>
      <ul className="mt-2 border-t-2 border-charcoal">{children}</ul>
    </section>
  );
}

export function Row({ name, detail, value }: { name: ReactNode; detail?: ReactNode; value?: ReactNode }) {
  return (
    <li className="flex items-baseline justify-between gap-4 border-b border-stone-300 py-3">
      <span className="min-w-0 break-words">
        <span className="block text-lg font-semibold">{name}</span>
        {detail && <span className="block text-stone-600 tabular-nums">{detail}</span>}
      </span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </li>
  );
}

interface Bar {
  key: string;
  name: ReactNode;
  detail: string;
  /** How long the bar is, compared to the others. */
  size: number;
  value: string;
}

/** A list with a bar under each line. */
export function Bars({ title, rows }: { title: string; rows: Bar[] }) {
  const most = Math.max(...rows.map(({ size }) => size), 1);
  return (
    <section className="mt-8">
      <h2 className="text-2xl">{title}</h2>
      <ul className="mt-3 space-y-3">
        {rows.map(({ key, name, detail, size, value }) => (
          <li key={key}>
            <span className="flex justify-between gap-4">
              <span className="min-w-0 break-words">
                <span className="font-semibold">{name}</span> <span className="text-stone-600 tabular-nums">{detail}</span>
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{value}</span>
            </span>
            <span aria-hidden className="mt-1 block h-3 border-l border-stone-500">
              <span className="block h-full rounded-r-sm bg-brand-dark" style={{ width: `${(size / most) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
