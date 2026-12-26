'use client';

import Link from 'next/link';
import { linkClass } from '@/components/ui';
import { QuoteForm } from '../../quote-form';
import { WithQuote } from '../../with-quote';

export function EditQuote({ id }: { id: string }) {
  return (
    <WithQuote id={id}>
      {(quote) =>
        quote.status !== 'accepted' ? (
          <QuoteForm quote={quote} />
        ) : (
          <>
            <h1 className="text-4xl">This quote cannot be edited</h1>
            <p className="mt-3 mb-5 text-lg">It was accepted. Change the job instead, or make a new quote.</p>
            <Link href={`/quotes/${quote.id}`} className={linkClass}>
              Back to the quote
            </Link>
          </>
        )
      }
    </WithQuote>
  );
}
