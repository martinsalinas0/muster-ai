import Link from 'next/link';
import { PAY_STATES, ownPayStateNames, payHref, payStateNames, type PayState } from '@/lib/contractor-pay';

/** Switches between what is owed, what is coming, and what was paid. */
export function PayTabs({ base, state, contractorId }: { base: '/contractor-pay' | '/pay'; state: PayState; contractorId?: string | null }) {
  const names = base === '/pay' ? ownPayStateNames : payStateNames;
  return (
    <nav aria-label="Which pay" className="mt-5 flex w-fit max-w-full flex-wrap overflow-hidden rounded-sm border-2 border-stone-400">
      {PAY_STATES.map((each) => (
        <Link
          key={each}
          href={payHref(base, each, contractorId)}
          aria-current={each === state ? 'true' : undefined}
          className={`px-3 py-2 font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-orange-700 sm:px-4 ${
            each === state ? 'bg-charcoal text-white' : 'hover:bg-stone-100'
          }`}
        >
          {names[each]}
        </Link>
      ))}
    </nav>
  );
}
