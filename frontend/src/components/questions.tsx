import type { ReactNode } from 'react';

/** Questions that open to show their answer. */
export function Questions({ items }: { items: readonly { question: string; answer: ReactNode }[] }) {
  return (
    <div className="border-t-2 border-charcoal">
      {items.map(({ question, answer }) => (
        <details key={question} className="group border-b border-stone-300">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-xl font-semibold focus-visible:outline-3 focus-visible:outline-orange-700 [&::-webkit-details-marker]:hidden">
            {question}
            <span aria-hidden="true" className="text-3xl leading-none text-orange-700">
              <span className="group-open:hidden">+</span>
              <span className="hidden group-open:inline">&minus;</span>
            </span>
          </summary>
          <div className="pb-5 text-lg">{answer}</div>
        </details>
      ))}
    </div>
  );
}
