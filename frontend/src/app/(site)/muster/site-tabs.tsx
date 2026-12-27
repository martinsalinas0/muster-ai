'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/muster', label: 'Overview' },
  { href: '/muster/features', label: 'Features' },
  { href: '/muster/pricing', label: 'Pricing' },
  { href: '/muster/questions', label: 'Questions' },
];

export function SiteTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="About Muster" className="order-last w-full sm:order-none sm:w-auto">
      <ul className="flex flex-wrap gap-x-5">
        {TABS.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className={`block border-b-3 py-2 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                pathname === href ? 'border-brand' : 'border-transparent hover:border-stone-500'
              }`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
