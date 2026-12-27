'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Confirm, ConfirmDelete } from '@/components/confirm';
import { EmailForm } from '@/components/email-form';
import { PrintButton } from '@/components/print-button';
import { Button, FormError, buttonClass } from '@/components/ui';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/jobs';
import { deviceTimeZone } from '@/lib/statements';
import { messageFor } from '@/lib/messages';
import { shownQuoteStatus, type FullQuote } from '@/lib/quotes';

const done = {
  send: 'Marked as sent',
  accept: 'Accepted. The job was created.',
  decline: 'Marked as declined',
};
type Action = keyof typeof done;
type Question = 'email' | 'remind' | 'accept' | 'decline' | 'delete';

/** What an owner or admin can do next, which depends on the status. The API enforces the same rules. */
export function QuoteActions({ quote, onChanged }: { quote: FullQuote; onChanged: (quote: FullQuote) => void }) {
  const router = useRouter();
  const status = useRef<HTMLParagraphElement>(null);
  const [asking, setAsking] = useState<Question | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const path = `/quotes/${quote.id}`;
  const is = (...statuses: FullQuote['status'][]) => statuses.includes(quote.status);

  // Still open for an answer, so not expired.
  const waiting = shownQuoteStatus(quote) === 'sent';

  async function act(action: Action) {
    const body = action === 'send' ? undefined : { revision: quote.revision };
    onChanged(await api.request<FullQuote>('POST', `${path}/${action}`, body));
    setMessage(done[action]);
    setAsking(null);
    status.current?.focus();
  }

  async function markSent() {
    setPending(true);
    setMessage('');
    setError(null);
    try {
      await act('send');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  function ask(what: Question) {
    setMessage('');
    setError(null);
    setAsking(what);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {is('draft', 'sent') && asking !== 'email' && (
          <Button kind={is('draft') ? 'primary' : 'secondary'} inline onClick={() => ask('email')}>
            {quote.emailedAt ? 'Email again' : 'Email quote'}
          </Button>
        )}
        {is('draft') && (
          <Button kind="secondary" inline pending={pending} onClick={markSent}>
            Mark as sent
          </Button>
        )}
        {waiting && asking !== 'remind' && (
          <Button kind="secondary" inline onClick={() => ask('remind')}>
            {quote.remindedAt ? 'Follow up again' : 'Follow up'}
          </Button>
        )}
        {is('sent') && asking !== 'accept' && (
          <Button inline onClick={() => ask('accept')}>
            Mark as accepted
          </Button>
        )}
        {is('sent') && asking !== 'decline' && (
          <Button kind="secondary" inline onClick={() => ask('decline')}>
            Mark as declined
          </Button>
        )}
        {is('accepted') && (
          <Link href={`/invoices/new?quote=${quote.id}`} className={buttonClass()}>
            Create invoice
          </Link>
        )}
        {!is('accepted') && (
          <Link href={`${path}/edit`} className={buttonClass('secondary')}>
            Edit
          </Link>
        )}
        <PrintButton />
        {is('draft') && asking !== 'delete' && (
          <Button kind="secondary" inline onClick={() => ask('delete')}>
            Delete
          </Button>
        )}
        <p ref={status} tabIndex={-1} role="status" className="text-stone-600 outline-none">
          {message}
        </p>
      </div>
      {is('draft') && (
        <p className="text-stone-600">
          The customer cannot see a draft. Email it, or mark it as sent if you deliver it yourself.
        </p>
      )}
      {quote.answeredBy && (
        <p className="text-stone-600">
          {quote.answeredBy === 'customer' ? 'The customer answered this quote.' : 'Your company recorded this answer.'}
          {is('declined') && ' Edit it to make a new offer.'}
          {is('accepted') && !quote.jobId && ' Its job was deleted or moved to another customer.'}
        </p>
      )}
      {quote.emailedAt && (
        <p className="break-words text-stone-600">
          Last emailed to {quote.emailedTo} on {formatTime(quote.emailedAt)}.
        </p>
      )}
      {quote.remindedAt && <p className="text-stone-600">Last followed up on {formatTime(quote.remindedAt)}.</p>}
      <FormError>{error}</FormError>
      {asking === 'email' && (
        <EmailForm<FullQuote>
          path={`${path}/email`}
          defaultEmail={quote.emailedTo ?? quote.customerEmail ?? null}
          submit="Send email"
          hint="They get a private link to see, accept, or decline this quote without a login. It replaces any link you sent before."
          onCancel={() => setAsking(null)}
          onSent={(sent, email) => {
            onChanged(sent);
            setMessage(`Emailed to ${email}`);
            setAsking(null);
            status.current?.focus();
          }}
        />
      )}
      {asking === 'remind' && (
        <EmailForm<FullQuote>
          key="remind"
          path={`${path}/remind`}
          defaultEmail={quote.emailedTo ?? quote.customerEmail ?? null}
          submit="Send follow-up"
          extra={{ timeZone: deviceTimeZone() }}
          hint="A short email with the total, the last day it is valid, and a new private link to answer it. It replaces any link you sent before."
          onCancel={() => setAsking(null)}
          onSent={(sent, email) => {
            onChanged(sent);
            setMessage(`Follow-up sent to ${email}`);
            setAsking(null);
            status.current?.focus();
          }}
        />
      )}
      {asking === 'accept' && (
        <Confirm
          key="accept"
          kind="primary"
          question={`Did the customer accept quote #${quote.number}?`}
          consequence="This creates the job. The quote can no longer be changed."
          confirm="Yes, create the job"
          cancel="Not yet"
          onCancel={() => setAsking(null)}
          action={() => act('accept')}
        />
      )}
      {asking === 'decline' && (
        <Confirm
          key="decline"
          question={`Mark quote #${quote.number} as declined?`}
          consequence="The customer can no longer accept it, unless you edit it and send it again."
          confirm="Mark as declined"
          cancel="Go back"
          onCancel={() => setAsking(null)}
          action={() => act('decline')}
        />
      )}
      {asking === 'delete' && (
        <ConfirmDelete
          key="delete"
          path={path}
          question={`Delete draft #${quote.number}?`}
          consequence="This cannot be undone."
          confirm="Delete draft"
          cancel="Keep draft"
          onCancel={() => setAsking(null)}
          onDeleted={() => router.replace('/quotes')}
        />
      )}
    </div>
  );
}
