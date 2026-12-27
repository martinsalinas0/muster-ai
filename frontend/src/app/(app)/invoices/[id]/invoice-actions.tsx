'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Confirm, ConfirmDelete } from '@/components/confirm';
import { EmailForm } from '@/components/email-form';
import { PrintButton } from '@/components/print-button';
import { Button, FormError, buttonClass } from '@/components/ui';
import { api } from '@/lib/api';
import { shownStatus, type FullInvoice } from '@/lib/invoices';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { PaymentForm } from './payments';

const done = {
  send: 'Marked as sent',
  void: 'Voided',
};
type Action = keyof typeof done;

/** What the owner can do next, which depends on the status. The API enforces the same rules. */
export function InvoiceActions({ invoice, onChanged }: { invoice: FullInvoice; onChanged: (invoice: FullInvoice) => void }) {
  const router = useRouter();
  const status = useRef<HTMLParagraphElement>(null);
  const [asking, setAsking] = useState<'email' | 'remind' | 'payment' | 'void' | 'delete' | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const path = `/invoices/${invoice.id}`;
  const pastDue = shownStatus(invoice) === 'overdue';
  const is = (...statuses: FullInvoice['status'][]) => statuses.includes(invoice.status);

  async function act(action: Action) {
    onChanged(await api.request<FullInvoice>('POST', `${path}/${action}`));
    setMessage(done[action]);
    setAsking(null);
    status.current?.focus();
  }

  async function run(action: Action) {
    setPending(true);
    setMessage('');
    setError(null);
    try {
      await act(action);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  function ask(what: 'email' | 'remind' | 'payment' | 'void' | 'delete') {
    setMessage('');
    setError(null);
    setAsking(what);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {!is('void') && asking !== 'email' && (
          <Button kind={is('draft') ? 'primary' : 'secondary'} inline onClick={() => ask('email')}>
            {invoice.emailedAt ? 'Email again' : 'Email invoice'}
          </Button>
        )}
        {is('draft') && (
          <Button kind="secondary" inline pending={pending} onClick={() => run('send')}>
            Mark as sent
          </Button>
        )}
        {is('sent') && asking !== 'payment' && (
          <Button inline onClick={() => ask('payment')}>
            Record payment
          </Button>
        )}
        {pastDue && asking !== 'remind' && (
          <Button kind="secondary" inline onClick={() => ask('remind')}>
            {invoice.remindedAt ? 'Remind again' : 'Send reminder'}
          </Button>
        )}
        {is('draft', 'sent') && (
          <Link href={`${path}/edit`} className={buttonClass('secondary')}>
            Edit
          </Link>
        )}
        <PrintButton />
        {is('sent') && invoice.paidCents === 0 && asking !== 'void' && (
          <Button kind="secondary" inline onClick={() => ask('void')}>
            Void
          </Button>
        )}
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
      {invoice.emailedAt && (
        <p className="break-words text-stone-600">
          Last emailed to {invoice.emailedTo} on {formatTime(invoice.emailedAt)}.
        </p>
      )}
      {invoice.remindedAt && <p className="text-stone-600">Last reminded on {formatTime(invoice.remindedAt)}.</p>}
      <FormError>{error}</FormError>
      {asking === 'payment' && (
        <PaymentForm
          invoice={invoice}
          onCancel={() => setAsking(null)}
          onSaved={(saved) => {
            onChanged(saved);
            setMessage(saved.status === 'paid' ? 'Payment recorded. This invoice is paid.' : 'Payment recorded');
            setAsking(null);
            status.current?.focus();
          }}
        />
      )}
      {asking === 'email' && (
        <EmailForm<FullInvoice>
          path={`${path}/email`}
          defaultEmail={invoice.emailedTo ?? invoice.customerEmail ?? null}
          submit="Send email"
          hint="They get a private link that opens this invoice without a login. It replaces any link you sent before."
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
        <EmailForm<FullInvoice>
          key="remind"
          path={`${path}/remind`}
          defaultEmail={invoice.emailedTo ?? invoice.customerEmail ?? null}
          submit="Send reminder"
          extra={{ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }}
          hint="A polite email with the due date, what is still owed, and a new private link. It replaces any link you sent before."
          onCancel={() => setAsking(null)}
          onSent={(sent, email) => {
            onChanged(sent);
            setMessage(`Reminder sent to ${email}`);
            setAsking(null);
            status.current?.focus();
          }}
        />
      )}
      {asking === 'void' && (
        <Confirm
          key="void"
          question={`Void invoice #${invoice.number}?`}
          consequence="It stays on record but no longer counts as owed. This cannot be undone."
          confirm="Void invoice"
          cancel="Keep invoice"
          onCancel={() => setAsking(null)}
          action={() => act('void')}
        />
      )}
      {asking === 'delete' && (
        <ConfirmDelete
          key="delete"
          path={path}
          question={`Delete draft #${invoice.number}?`}
          consequence="This cannot be undone."
          confirm="Delete draft"
          cancel="Keep draft"
          onCancel={() => setAsking(null)}
          onDeleted={() => router.replace('/invoices')}
        />
      )}
    </div>
  );
}
