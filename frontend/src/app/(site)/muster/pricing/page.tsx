import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass, linkClass } from '@/components/classes';
import { PLANS } from '@/lib/plans';

export const metadata: Metadata = {
  title: { absolute: 'Pricing | Muster by Prossfora' },
  description: `Muster costs from $${PLANS[0].price} to $${PLANS.at(-1)!.price} a month.`,
};

export default function Page() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="text-5xl md:text-6xl">Pricing</h1>
      <p className="mt-3 max-w-prose text-xl text-stone-600">
        Pick the one that sounds like you. You can say you are not sure yet, and we will help you choose.
      </p>
      <ul className="mt-10 grid gap-6 lg:grid-cols-3">
        {PLANS.map(({ id, name, price, who, includes, action }) => (
          <li
            key={id}
            className={`flex flex-col rounded-sm border-2 p-6 ${id === 'pro' ? 'border-brand' : 'border-stone-300'}`}
          >
            <h2 className="text-3xl">{name}</h2>
            <p className="mt-1 text-stone-600">{who}</p>
            <p className="mt-5">
              <span className="font-display text-6xl font-bold">${price}</span>{' '}
              <span className="text-lg text-stone-600">a month</span>
            </p>
            <ul className="mt-5 mb-8 space-y-2.5">
              {includes.map((item) => (
                <li key={item} className="border-l-4 border-stone-300 pl-3">
                  {item}
                </li>
              ))}
            </ul>
            <Link
              href={`/request-access?plan=${id}`}
              className={`mt-auto ${buttonClass(id === 'pro' ? 'primary' : 'secondary')}`}
            >
              {action}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 max-w-prose text-lg">
        These are early prices and may change. You are not charged when you ask for access.
      </p>
      <p className="mt-3 max-w-prose text-lg">
        Want to know more first?{' '}
        <Link href="/muster/questions" className={linkClass}>
          Read the common questions
        </Link>{' '}
        or{' '}
        <Link href="/request-access" className={linkClass}>
          send us yours
        </Link>
        .
      </p>
    </div>
  );
}
