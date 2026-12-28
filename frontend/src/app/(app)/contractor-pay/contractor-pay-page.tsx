'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { DateRange } from '@/components/date-range';
import { Problem, Waiting } from '@/components/gate';
import { PayTabs } from '@/components/pay-tabs';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { loadAll } from '@/lib/calendar';
import { byContractor, payHref, payPath, readPayState, setPaid, totalOf, type Pay, type PayState } from '@/lib/contractor-pay';
import { rangeOf, rangeProblem, type Range } from '@/lib/exports';
import { dayFromNow, formatDate } from '@/lib/invoices';
import { formatDay, formatMoney, statusNames } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

const ABOUT: Record<PayState, string> = {
  owed: 'What you owe contractors for completed jobs. Set the amount on the job, under Costs and profit.',
  upcoming: 'Agreed for jobs that are not completed yet, or were cancelled.',
  paid: 'What you marked as paid on these days.',
};
const EMPTY: Record<PayState, string> = {
  owed: 'You owe contractors nothing.',
  upcoming: 'Nothing is agreed for jobs that are not completed.',
  paid: 'Nothing was paid on these days.',
};
const textButton = `cursor-pointer ${linkClass}`;

/** What every contractor is owed. For owners and admins. */
export function ContractorPayPage() {
  const params = useSearchParams();
  const state = readPayState(params);
  const contractorId = params.get('contractor');
  const [range, setRange] = useState(() => rangeOf('this-year'));
  // Half-typed dates keep the last list on the page.
  const [shown, setShown] = useState(range);

  function change(next: Range) {
    setRange(next);
    if (!rangeProblem(next)) setShown(next);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Contractor pay</h1>
      <p className="mt-2 text-lg text-stone-600">{ABOUT[state]} Muster keeps track, but does not send money.</p>
      <PayTabs base="/contractor-pay" state={state} contractorId={contractorId} />
      {contractorId && (
        <p className="mt-4">
          Showing one contractor.{' '}
          <Link href={payHref('/contractor-pay', state)} className={linkClass}>
            Show everyone
          </Link>
        </p>
      )}
      {state === 'paid' && <DateRange range={range} onChange={change} />}
      <List key={`${state} ${contractorId}`} state={state} path={payPath('/contractor-pay', state, shown, contractorId)} />
    </div>
  );
}

function List({ state, path }: { state: PayState; path: string }) {
  const { data, error, loading, reload } = useLoad<Pay[]>(path, loadAll);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [paidOn, setPaidOn] = useState(() => dayFromNow());

  async function mark(pay: readonly Pay[], day: string | null) {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await setPaid(pay.map(({ id }) => id), day);
      const what = `${formatMoney(totalOf(pay))} to ${pay[0]!.contractorName}`;
      setMessage(day ? `Marked as paid: ${what}` : `Marked as not paid: ${what}`);
    } catch (err) {
      setProblem(messageFor(err));
    } finally {
      setBusy(false);
      reload();
    }
  }

  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <p role="status" className="mt-4 min-h-6 text-stone-600">
        {message}
      </p>
      <FormError>{problem}</FormError>
      {data.length === 0 ? (
        <p className="mt-3 border-l-4 border-stone-300 px-4 py-2 text-lg">{EMPTY[state]}</p>
      ) : (
        <>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {formatMoney(totalOf(data))} {state === 'paid' ? 'paid' : state === 'owed' ? 'to pay' : 'agreed'}
          </p>
          {state !== 'paid' && (
            <div className="mt-4 max-w-56">
              <Field label="Paid on" name="paidOn" type="date" max="9999-12-31" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
          )}
          {byContractor(data).map(({ id, name, pay }) => (
            <section key={id} aria-label={name} className="mt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="min-w-0 text-2xl break-words">
                  <Link href={`/contractors/${id}`} className={linkClass}>
                    {name}
                  </Link>
                </h2>
                <p className="text-xl font-semibold tabular-nums">{formatMoney(totalOf(pay))}</p>
              </div>
              <ul className="mt-2 border-t-2 border-charcoal">
                {pay.map((each) => (
                  <li key={each.id} className="space-y-1 border-b border-stone-300 py-3">
                    <div className="flex items-baseline justify-between gap-4">
                      <Link href={`/jobs/${each.jobId}`} className={`min-w-0 text-lg break-words ${linkClass}`}>
                        {each.jobTitle}
                      </Link>
                      <span className="text-lg font-semibold tabular-nums">{formatMoney(each.amountCents)}</span>
                    </div>
                    <p className="break-words text-stone-600">
                      {each.customerName}, {each.completedAt ? `completed ${formatDay(each.completedAt)}` : statusNames[each.jobStatus].toLowerCase()}
                      {each.description && `. ${each.description}`}
                    </p>
                    <p className="flex flex-wrap gap-x-5">
                      {each.paidOn && <span className="font-semibold text-green-800">Paid {formatDate(each.paidOn)}</span>}
                      <button
                        type="button"
                        aria-label={`${each.paidOn ? 'Mark as not paid' : 'Mark as paid'}: ${each.jobTitle}, ${name}`}
                        disabled={busy || (!each.paidOn && !paidOn)}
                        onClick={() => mark([each], each.paidOn ? null : paidOn)}
                        className={`${textButton} disabled:opacity-60`}
                      >
                        {each.paidOn ? 'Mark as not paid' : 'Mark as paid'}
                      </button>
                    </p>
                  </li>
                ))}
              </ul>
              {state === 'owed' && pay.length > 1 && (
                <div className="mt-3">
                  <Button type="button" kind="secondary" inline disabled={busy || !paidOn} onClick={() => mark(pay, paidOn)}>
                    Mark all {formatMoney(totalOf(pay))} as paid
                  </Button>
                </div>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
