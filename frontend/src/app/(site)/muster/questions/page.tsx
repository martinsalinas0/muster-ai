import type { Metadata } from 'next';
import { linkClass } from '@/components/classes';
import { MakerLink } from '../maker-link';

export const metadata: Metadata = {
  title: { absolute: 'Questions | Muster by JD SalCo' },
  description: 'Common questions about Muster: who it is for, how to join, what customers and contractors see, and what it costs.',
};

const QUESTIONS = [
  [
    'What kind of company is it for?',
    'Any company that sends people to do work at a customer’s home or building: plumbing, electrical, HVAC, roofing, landscaping, cleaning, and so on. It works for one person and for a company with a crew.',
  ],
  [
    'How do I get it?',
    'Ask for access with the form. Once your company is approved, you get an email with a link. You choose a password, and your company is ready to use.',
  ],
  [
    'How much does it cost?',
    'Personal is free, Pro is $30 a month, and Enterprise is $100 a month. These are early prices and may change, and you are not charged when you ask for access.',
  ],
  ['Do I need to install anything?', 'No. It runs in the browser of your phone, tablet, or computer.'],
  [
    'Do my customers need a login?',
    'No. They can open a quote or invoice from an email, and accept or decline the quote right there. You can also give a customer a login, so they see all their visits, quotes, and invoices.',
  ],
  [
    'Can my contractors see what I charge?',
    'No. A contractor sees only the jobs they are on, and never the price. You choose whether they see a customer’s phone, email, and address.',
  ],
  [
    'Can customers pay online?',
    'Not yet. You send the invoice from Muster, get paid the way you do now, and record the payment.',
  ],
  ['Can other companies see my records?', 'No. Every company’s customers, jobs, and invoices are kept apart.'],
  [
    'Can I take my records with me?',
    'Yes. Owners and admins can download customers, invoices, and payments as spreadsheets.',
  ],
  [
    'Who makes Muster?',
    <>
      <MakerLink className={linkClass} />, a custom software company in Austin, Texas.
    </>,
  ],
] as const;

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-5xl md:text-6xl">Common questions</h1>
      <div className="mt-8 border-t-2 border-charcoal">
        {QUESTIONS.map(([question, answer]) => (
          <details key={question} className="group border-b border-stone-300">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-xl font-semibold focus-visible:outline-3 focus-visible:outline-orange-700 [&::-webkit-details-marker]:hidden">
              {question}
              <span aria-hidden="true" className="text-3xl leading-none text-orange-700">
                <span className="group-open:hidden">+</span>
                <span className="hidden group-open:inline">&minus;</span>
              </span>
            </summary>
            <p className="pb-5 text-lg">{answer}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
