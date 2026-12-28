'use client';

import Link from 'next/link';
import { Detail } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { linkClass } from '@/components/ui';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { ageText, countText, lateText, owedPath, type OwedReport } from '@/lib/reports';
import { useLoad } from '@/lib/use-load';
import { Figures, Row, Rows } from '../parts';

/** Unpaid invoices by customer, and how late they are. For owners and admins. */
export function OwedPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Who owes you</h1>
      <p className="mt-2 text-stone-600">Every invoice you sent that is not fully paid, as of today.</p>
      <Report />
    </div>
  );
}

function Report() {
  const { data, error, reload } = useLoad<OwedReport>(owedPath());
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { totals, ages, customers } = data;
  const most = Math.max(...ages.map(({ owedCents }) => owedCents));
  return (
    <>
      <Figures>
        <Detail label="Owed to you">{formatMoney(totals.owedCents)}</Detail>
        <Detail label="Past due">{formatMoney(totals.lateCents)}</Detail>
        <Detail label="Unpaid invoices">{totals.invoices}</Detail>
        <Detail label="Customers">{totals.customers}</Detail>
      </Figures>
      {totals.invoices === 0 ? (
        <p className="mt-6 text-lg text-stone-600">Nobody owes you anything.</p>
      ) : (
        <>
          <section className="mt-8">
            <h2 className="text-2xl">How late it is</h2>
            <ul className="mt-3 space-y-3">
              {ages.map(({ age, invoices, owedCents }) => (
                <li key={age}>
                  <span className="flex justify-between gap-4">
                    <span>
                      <span className="font-semibold">{ageText[age]}</span>{' '}
                      <span className="text-stone-600">{countText(invoices, 'invoice')}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatMoney(owedCents)}</span>
                  </span>
                  <span aria-hidden className="mt-1 block h-3 border-l border-stone-500">
                    <span className="block h-full rounded-r-sm bg-brand-dark" style={{ width: `${(owedCents / most) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <Rows title="By customer">
            {customers.map((customer) => (
              <Row
                key={customer.id}
                name={
                  <Link href={`/customers/${customer.id}`} className={linkClass}>
                    {customer.name}
                  </Link>
                }
                detail={customer.invoices.map((invoice) => (
                  <span key={invoice.id} className="block py-0.5">
                    <Link href={`/invoices/${invoice.id}`} className={linkClass}>
                      Invoice #{invoice.number}
                    </Link>
                    : {formatMoney(invoice.owedCents)}, <span className="whitespace-nowrap">{lateText(invoice)}</span>
                  </span>
                ))}
                value={formatMoney(customer.owedCents)}
              />
            ))}
          </Rows>
          {totals.customers > customers.length && (
            <p className="mt-3 text-stone-600">
              These are the {customers.length} who owe the most. The numbers above count all {totals.customers}.
            </p>
          )}
        </>
      )}
    </>
  );
}
