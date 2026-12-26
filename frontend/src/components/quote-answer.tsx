'use client';

import { useRef, useState } from 'react';
import { formatMoney } from '@/lib/jobs';
import { shownQuoteStatus, type QuoteDocument } from '@/lib/quotes';
import { Confirm } from './confirm';
import { Button } from './ui';

export type QuoteChoice = 'accept' | 'decline';

interface Props {
  quote: QuoteDocument;
  /** Sends the answer and shows the answered quote. */
  onAnswer: (choice: QuoteChoice) => Promise<void>;
}

const thanks = {
  accepted: 'You accepted this quote. The company will contact you about the work.',
  declined: 'You declined this quote.',
};

/** Lets a customer accept or decline, and says so once it is done. */
export function QuoteAnswer({ quote, onAnswer }: Props) {
  const status = useRef<HTMLParagraphElement>(null);
  const [asking, setAsking] = useState<QuoteChoice | null>(null);
  const shown = shownQuoteStatus(quote);

  if (shown === 'expired') {
    return <p className="text-lg">This quote has expired. Contact {quote.company.name} for a new one.</p>;
  }
  async function send(choice: QuoteChoice) {
    await onAnswer(choice);
    setAsking(null);
    status.current?.focus();
  }

  return (
    <div className="space-y-4">
      <p ref={status} tabIndex={-1} role="status" className="text-lg outline-none empty:hidden">
        {shown === 'accepted' || shown === 'declined' ? thanks[shown] : ''}
      </p>
      {shown === 'sent' && !asking && (
        <div className="flex flex-wrap gap-3">
          <Button inline onClick={() => setAsking('accept')}>
            Accept quote
          </Button>
          <Button kind="secondary" inline onClick={() => setAsking('decline')}>
            Decline
          </Button>
        </div>
      )}
      {shown === 'sent' && asking === 'accept' && (
        <Confirm
          key="accept"
          kind="primary"
          question={`Accept this quote for ${formatMoney(quote.totalCents)}?`}
          consequence={`This tells ${quote.company.name} to go ahead. Nothing is charged now.`}
          confirm="Yes, accept"
          cancel="Not yet"
          onCancel={() => setAsking(null)}
          action={() => send('accept')}
        />
      )}
      {shown === 'sent' && asking === 'decline' && (
        <Confirm
          key="decline"
          question="Decline this quote?"
          consequence={`${quote.company.name} would have to send you a new one if you change your mind.`}
          confirm="Yes, decline"
          cancel="Go back"
          onCancel={() => setAsking(null)}
          action={() => send('decline')}
        />
      )}
    </div>
  );
}
