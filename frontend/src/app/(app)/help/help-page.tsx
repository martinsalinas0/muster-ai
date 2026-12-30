'use client';

import Link from 'next/link';
import { UserOnly, isStaff } from '@/components/gate';
import { LegalLinks } from '@/components/legal-links';
import { Questions } from '@/components/questions';
import { linkClass } from '@/components/ui';
import type { Company, User } from '@/lib/api';
import { helpFor } from '@/lib/help';
import { CONTACT_HREF } from '@/lib/site';

export function HelpPage() {
  return <UserOnly>{({ user, company }) => <Help user={user} company={company} />}</UserOnly>;
}

function Help({ user, company }: { user: User; company: Company }) {
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Help</h1>
      {helpFor(user).map(({ title, topics }) => (
        <section key={title} aria-label={title} className="mt-8">
          <h2 className="mb-3 text-2xl">{title}</h2>
          <Questions
            items={topics.map(({ question, answer, link }) => ({
              question,
              answer: (
                <>
                  <p>{answer}</p>
                  {link && (
                    <p className="mt-2">
                      <Link href={link.href} className={linkClass}>
                        {link.label}
                      </Link>
                    </p>
                  )}
                </>
              ),
            }))}
          />
        </section>
      ))}
      <section aria-labelledby="contact" className="mt-10">
        <h2 id="contact" className="text-2xl">
          Still stuck?
        </h2>
        {user.role !== 'owner' && (
          <p className="mt-3 text-lg break-words">
            {isStaff(user)
              ? `Ask the owner of ${company.name} first. They decide what you see and can fix your login.`
              : `For anything about your jobs, visits, or money, contact ${company.name}. They can also fix your login.`}
          </p>
        )}
        <p className="mt-3 text-lg">
          If Muster itself does not work,{' '}
          <a href={CONTACT_HREF} className={linkClass}>
            contact JD SalCo
          </a>
          , who make it. Say what you pressed and what happened. Leave out passwords and customers&apos; details.
        </p>
      </section>
      <div className="mt-10 border-t-2 border-stone-200 pt-4">
        <LegalLinks className={`inline-block py-2 ${linkClass}`} />
      </div>
    </div>
  );
}
