'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { CompanyLines, Logo } from '@/components/company-lines';
import { Detail } from '@/components/detail';
import { EmailForm } from '@/components/email-form';
import { TotalRow } from '@/components/line-table';
import { PrintButton } from '@/components/print-button';
import { Button, linkClass } from '@/components/ui';
import { WithRecord } from '@/components/with-record';
import { dayFromNow, formatDate } from '@/lib/invoices';
import { formatMoney } from '@/lib/jobs';
import { deviceTimeZone, statementPath, type Statement } from '@/lib/statements';

/** Everything a customer owes, to print or email. For owners and admins. */
export function StatementPage({ customerId }: { customerId: string }) {
  return (
    <WithRecord<Statement>
      path={statementPath(customerId)}
      missing="This customer was not found"
      back={{ href: '/customers', label: 'All customers' }}
    >
      {(statement) => <View statement={statement} />}
    </WithRecord>
  );
}

const columns =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_8rem] print:grid-cols-[minmax(0,1fr)_8rem_8rem_8rem]';
const wideOnly = 'hidden sm:block print:block';

function View({ statement }: { statement: Statement }) {
  const { company, customer, invoices, owedCents, pastDueCents } = statement;
  const status = useRef<HTMLParagraphElement>(null);
  const [emailing, setEmailing] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <>
      <p className="mb-5 print:hidden">
        <Link href={`/customers/${customer.id}`} className={linkClass}>
          {customer.name}
        </Link>
      </p>
      <Logo company={company} />
      <h1 className="text-4xl">Statement</h1>
      <div className="mt-5 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          {invoices.length > 0 && !emailing && (
            <Button
              inline
              onClick={() => {
                setMessage('');
                setEmailing(true);
              }}
            >
              Email statement
            </Button>
          )}
          <PrintButton />
          <p ref={status} tabIndex={-1} role="status" className="break-words text-stone-600 outline-none">
            {message}
          </p>
        </div>
        {emailing && (
          <EmailForm<{ emailedTo: string }>
            path={`/customers/${customer.id}/statement/email`}
            defaultEmail={customer.email}
            submit="Send statement"
            extra={{ timeZone: deviceTimeZone() }}
            hint="They get the list of unpaid invoices and the total. Links you sent for each invoice keep working."
            onCancel={() => setEmailing(false)}
            onSent={(_, email) => {
              setMessage(`Emailed to ${email}`);
              setEmailing(false);
              status.current?.focus();
            }}
          />
        )}
      </div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2 print:grid-cols-2">
        <Detail label="From">
          <CompanyLines company={company} />
        </Detail>
        <Detail label="Customer">
          {customer.name}
          {customer.address && <span className="block font-normal">{customer.address}</span>}
        </Detail>
        <Detail label="Date">{formatDate(dayFromNow())}</Detail>
      </dl>
      {invoices.length === 0 ? (
        <p className="mt-8 text-lg">This customer owes nothing. Drafts, paid invoices, and void ones are not counted.</p>
      ) : (
        <>
          <div aria-hidden className={`mt-8 border-b-2 border-charcoal pb-2 font-semibold ${columns}`}>
            <span>Invoice</span>
            <span className={wideOnly}>Due</span>
            <span className={`text-right ${wideOnly}`}>Total</span>
            <span className="text-right">Owed</span>
          </div>
          <ul>
            {invoices.map((line) => (
              <li key={line.id} className={`border-b border-stone-300 py-3 ${columns}`}>
                <span className="min-w-0 break-words">
                  <Link href={`/invoices/${line.id}`} className={`${linkClass} print:no-underline`}>
                    #{line.number}
                  </Link>
                  {line.jobTitle && <span className="block">{line.jobTitle}</span>}
                  <span className="block text-stone-600 sm:hidden print:hidden">Due {formatDate(line.dueOn)}</span>
                  {line.paidCents > 0 && <span className="block text-stone-600">Paid {formatMoney(line.paidCents)} so far</span>}
                  {line.isPastDue && <span className="block font-semibold text-red-700">Past due</span>}
                </span>
                <span className={wideOnly}>{formatDate(line.dueOn)}</span>
                <span className={`text-right tabular-nums ${wideOnly}`}>{formatMoney(line.totalCents)}</span>
                <span className="text-right font-semibold tabular-nums">{formatMoney(line.owedCents)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 ml-auto max-w-xs space-y-1 text-lg">
            {pastDueCents > 0 && <TotalRow label="Past due" cents={pastDueCents} />}
            <TotalRow label="Total owed" cents={owedCents} strong />
          </dl>
        </>
      )}
    </>
  );
}
