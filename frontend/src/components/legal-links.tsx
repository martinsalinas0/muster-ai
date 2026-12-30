import Link from 'next/link';
import { CONTACT_HREF, LEGAL_PAGES } from '@/lib/site';

/** Privacy, terms, and how to reach the people who make Muster. */
export function LegalLinks({ className }: { className: string }) {
  return (
    <ul className="flex flex-wrap gap-x-6">
      {LEGAL_PAGES.map(({ href, label }) => (
        <li key={href}>
          <Link href={href} className={className}>
            {label}
          </Link>
        </li>
      ))}
      <li>
        <a href={CONTACT_HREF} className={className}>
          Contact
        </a>
      </li>
    </ul>
  );
}
