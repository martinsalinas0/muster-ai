'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { DateRange } from '@/components/date-range';
import { Problem, Redirect, UserOnly, Waiting } from '@/components/gate';
import { PayTabs } from '@/components/pay-tabs';
import { linkClass } from '@/components/ui';
import { loadAll } from '@/lib/calendar';
import { payPath, readPayState, totalOf, type OwnPay, type PayState } from '@/lib/contractor-pay';
import { rangeOf, rangeProblem, type Range } from '@/lib/exports';
import { formatDate } from '@/lib/invoices';
import { formatDay, formatMoney, statusNames } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

const EMPTY: Record<PayState, string> = {
  owed: 'Nothing is waiting to be paid.',
  upcoming: 'No pay is set for jobs that are not completed.',
  paid: 'Nothing was paid on these days.',
};
const SUMS: Record<PayState, string> = { owed: 'to be paid', upcoming: 'for jobs that are not completed yet, or were cancelled', paid: 'paid' };

/** For contractors, to look at. Owners and admins have the contractor pay page. */
export function OwnPayPage() {
  return <UserOnly>{({ user, company }) => (user.role === 'contractor' ? <List company={company.name} /> : <Redirect to="/" />)}</UserOnly>;
}

function List({ company }: { company: string }) {
  const state = readPayState(useSearchParams());
  const [range, setRange] = useState(() => rangeOf('this-year'));
  const [shown, setShown] = useState(range);

  function change(next: Range) {
    setRange(next);
    if (!rangeProblem(next)) setShown(next);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Your pay</h1>
      <p className="mt-2 text-stone-600">What {company} entered for your jobs. If something is missing, ask them.</p>
      <PayTabs base="/pay" state={state} />
      {state === 'paid' && <DateRange range={range} onChange={change} />}
      <Rows key={state} state={state} path={payPath('/my/pay', state, shown)} />
    </div>
  );
}

function Rows({ state, path }: { state: PayState; path: string }) {
  const { data, error, loading, reload } = useLoad<OwnPay[]>(path, loadAll);
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  if (data.length === 0) return <p className="mt-6 border-l-4 border-stone-300 px-4 py-2 text-lg">{EMPTY[state]}</p>;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <p className="mt-6 text-2xl font-semibold tabular-nums">
        {formatMoney(totalOf(data))} {SUMS[state]}
      </p>
      <ul className="mt-3 border-t-2 border-charcoal">
        {data.map((pay) => (
          <li key={pay.id} className="flex items-baseline justify-between gap-4 border-b border-stone-300 py-3">
            <span className="min-w-0 break-words">
              <span className="block text-lg font-semibold">
                {pay.jobId ? (
                  <Link href={`/jobs/${pay.jobId}`} className={linkClass}>
                    {pay.jobTitle}
                  </Link>
                ) : (
                  pay.jobTitle
                )}
              </span>
              <span className="block text-stone-600">
                {pay.completedAt ? `Completed ${formatDay(pay.completedAt)}` : statusNames[pay.jobStatus]}
                {pay.paidOn && `, paid ${formatDate(pay.paidOn)}`}
              </span>
            </span>
            <span className="text-lg font-semibold tabular-nums">{formatMoney(pay.amountCents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
