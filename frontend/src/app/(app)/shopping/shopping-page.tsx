'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { FormError, linkClass } from '@/components/ui';
import { loadAll } from '@/lib/calendar';
import { formatSchedule } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import {
  WHENS,
  quantityText,
  readWhen,
  setGot,
  shoppingList,
  suppliesPath,
  whenHref,
  whenNames,
  type ShoppingItem,
  type SupplyOfJob,
  type When,
} from '@/lib/supplies';
import { useLoad } from '@/lib/use-load';

const EMPTY: Record<When, string> = {
  week: 'Nothing to get for this week.',
  next: 'Nothing to get for next week.',
  all: 'Nothing to get. Add parts on a job, under Parts to get.',
  undated: 'Jobs without a date need nothing.',
};

/** Everything the coming jobs need, added up. */
export function ShoppingPage() {
  const when = readWhen(useSearchParams());
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Shopping list</h1>
      <p className="mt-2 text-lg text-stone-600">
        What unfinished jobs need. Add parts on the job itself.{when === 'week' && ' Late jobs are here too.'}
      </p>
      <nav aria-label="Which jobs" className="mt-5 flex w-fit max-w-full flex-wrap overflow-hidden rounded-sm border-2 border-stone-400">
        {WHENS.map((each) => (
          <Link
            key={each}
            href={whenHref(each)}
            aria-current={each === when ? 'true' : undefined}
            className={`flex h-11 items-center px-3 font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-orange-700 sm:px-4 ${
              each === when ? 'bg-charcoal text-white' : 'hover:bg-stone-100'
            }`}
          >
            {whenNames[each]}
          </Link>
        ))}
      </nav>
      <List key={when} when={when} />
    </div>
  );
}

function List({ when }: { when: When }) {
  const { data, error, reload } = useLoad<SupplyOfJob[]>(suppliesPath(when), loadAll);
  const [busy, setBusy] = useState<ShoppingItem | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;
  const { toGet, got } = shoppingList(data);

  async function tick(item: ShoppingItem, isGot: boolean) {
    setBusy(item);
    setProblem(null);
    try {
      await setGot(item.supplies, isGot);
    } catch (err) {
      setProblem(messageFor(err));
    } finally {
      setBusy(null);
      reload();
    }
  }

  const rows = (items: ShoppingItem[], isGot: boolean) => (
    <ul className="mt-3 border-t-2 border-charcoal">
      {items.map((item) => (
        <li key={item.supplies[0]!.id} className="border-b border-stone-300 py-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={(busy === item) !== isGot}
              disabled={busy !== null}
              onChange={() => tick(item, !isGot)}
              className="mt-0.5 size-6 shrink-0 cursor-pointer accent-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
            />
            <span className={`min-w-0 text-lg font-semibold break-words ${isGot ? 'text-stone-600' : ''}`}>
              {quantityText(item.quantity, item.name)}
            </span>
          </label>
          <ul className="mt-1 space-y-1 pl-9">
            {item.supplies.map((supply) => (
              <li key={supply.id} className="break-words text-stone-600">
                {item.supplies.length > 1 && `${supply.quantity} for `}
                <Link href={`/jobs/${supply.jobId}`} className={linkClass}>
                  {supply.jobTitle}
                </Link>
                , {supply.customerName}, {formatSchedule(supply.scheduledStart, supply.scheduledEnd) ?? 'no date yet'}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <FormError>{problem}</FormError>
      <h2 className="mt-8 text-2xl">To get</h2>
      {toGet.length > 0 ? (
        rows(toGet, false)
      ) : (
        <p className="mt-3 border-l-4 border-stone-300 px-4 py-2 text-lg">
          {got.length > 0 ? 'You have everything.' : EMPTY[when]}
        </p>
      )}
      {got.length > 0 && (
        <>
          <h2 className="mt-8 text-2xl">Got</h2>
          {rows(got, true)}
        </>
      )}
    </>
  );
}
