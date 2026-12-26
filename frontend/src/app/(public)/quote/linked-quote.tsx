'use client';

import { PrintButton } from '@/components/print-button';
import { QuoteAnswer } from '@/components/quote-answer';
import { QuoteView } from '@/components/quote-view';
import { api } from '@/lib/api';
import type { QuoteDocument } from '@/lib/quotes';
import { WithLink } from '../with-link';

export function LinkedQuote() {
  return (
    <WithLink<QuoteDocument> what="quote">
      {(quote, token, onChanged) => (
        <QuoteView quote={quote}>
          <div className="space-y-4">
            <QuoteAnswer
              quote={quote}
              onAnswer={async (choice) => onChanged(await api.answerLink<QuoteDocument>(choice, token, quote.revision))}
            />
            <PrintButton />
          </div>
        </QuoteView>
      )}
    </WithLink>
  );
}
