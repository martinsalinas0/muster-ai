'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Confirm, ConfirmDelete } from '@/components/confirm';
import { Button, FormError, buttonClass } from '@/components/ui';
import { api } from '@/lib/api';
import type { FullInvoice } from '@/lib/invoices';
import { messageFor } from '@/lib/messages';

/** Printing is also how to save an invoice as a PDF. */
export function PrintButton() {
  return (
    <Button kind="secondary" inline onClick={() => window.print()}>
      Print
    </Button>
  );
}

const done = {
  send: 'Marked as sent',
  'mark-paid': 'Marked as paid',
  'mark-unpaid': 'Marked as unpaid',
  void: 'Voided',
};
type Action = keyof typeof done;

/** What the owner can do next, which depends on the status. The API enforces the same rules. */
export function InvoiceActions({ invoice, onChanged }: { invoice: FullInvoice; onChanged: (invoice: FullInvoice) => void }) {
  const router = useRouter();
  const status = useRef<HTMLParagraphElement>(null);
  const [asking, setAsking] = useState<'void' | 'delete' | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const path = `/invoices/${invoice.id}`;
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

  function ask(what: 'void' | 'delete') {
    setMessage('');
    setError(null);
    setAsking(what);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {is('draft') && (
          <Button inline pending={pending} onClick={() => run('send')}>
            Mark as sent
          </Button>
        )}
        {is('sent') && (
          <Button inline pending={pending} onClick={() => run('mark-paid')}>
            Mark as paid
          </Button>
        )}
        {is('paid') && (
          <Button kind="secondary" inline pending={pending} onClick={() => run('mark-unpaid')}>
            Mark as unpaid
          </Button>
        )}
        {is('draft', 'sent') && (
          <Link href={`${path}/edit`} className={buttonClass('secondary')}>
            Edit
          </Link>
        )}
        <PrintButton />
        {is('sent') && asking !== 'void' && (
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
          Only you can see a draft. Muster does not email invoices yet: marking it as sent shows it to the customer if they
          have a login. Otherwise, print it or save it as a PDF.
        </p>
      )}
      <FormError>{error}</FormError>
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
