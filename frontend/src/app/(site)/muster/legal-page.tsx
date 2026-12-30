import type { ReactNode } from 'react';

export interface LegalSection {
  title: string;
  /** Each is a paragraph, or a list. */
  body: readonly (ReactNode | readonly ReactNode[])[];
}

/** A long text with headings: the privacy policy and the terms. */
export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: readonly LegalSection[] }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-5xl md:text-6xl">{title}</h1>
      <p className="mt-3 text-stone-600">Last updated {updated}</p>
      {sections.map((section) => (
        <section key={section.title} aria-label={section.title} className="mt-10">
          <h2 className="border-b-2 border-charcoal pb-2 text-3xl">{section.title}</h2>
          {section.body.map((part, i) =>
            Array.isArray(part) ? (
              <ul key={i} className="mt-4 list-disc space-y-2 pl-6 text-lg">
                {part.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            ) : (
              <p key={i} className="mt-4 text-lg">
                {part as ReactNode}
              </p>
            ),
          )}
        </section>
      ))}
    </div>
  );
}
