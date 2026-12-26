'use client';

import Link from 'next/link';
import { useState } from 'react';
import { UserOnly, isManager } from '@/components/gate';
import { PrintButton } from '@/components/print-button';
import { QuoteAnswer } from '@/components/quote-answer';
import { QuoteView } from '@/components/quote-view';
import { linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import type { FullQuote } from '@/lib/quotes';
import { WithQuote } from '../with-quote';
import { QuoteActions } from './quote-actions';

export function QuoteDetails({ id }: { id: string }) {
  return <WithQuote id={id}>{(quote) => <Details loaded={quote} />}</WithQuote>;
}

function Details({ loaded }: { loaded: FullQuote }) {
  const [quote, setQuote] = useState(loaded);
  return (
    <UserOnly>
      {({ user }) => (
        <>
          <p className="mb-5 print:hidden">
            <Link href="/quotes" className={linkClass}>
              All quotes
            </Link>
          </p>
          <QuoteView
            quote={quote}
            customer={
              isManager(user) && (
                <Link href={`/customers/${quote.customerId}`} className={linkClass}>
                  {quote.customerName}
                </Link>
              )
            }
            job={
              quote.jobId && (
                <Link href={`/jobs/${quote.jobId}`} className={linkClass}>
                  {quote.jobTitle}
                </Link>
              )
            }
          >
            {isManager(user) ? (
              <QuoteActions quote={quote} onChanged={setQuote} />
            ) : (
              <div className="space-y-4">
                <QuoteAnswer
                  quote={quote}
                  onAnswer={async (choice) =>
                    setQuote(await api.request<FullQuote>('POST', `/quotes/${quote.id}/${choice}`, { revision: quote.revision }))
                  }
                />
                <PrintButton />
              </div>
            )}
          </QuoteView>
        </>
      )}
    </UserOnly>
  );
}
