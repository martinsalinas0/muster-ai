import type { Metadata } from 'next';
import { linkClass } from '@/components/classes';
import { Questions } from '@/components/questions';
import { CONTACT_HREF } from '@/lib/site';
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
  ['Do I need to install anything?', 'No. It runs in the browser of your phone, tablet, or computer. You can add it to the home screen of a phone, where it opens like an app.'],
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
  [
    'How do I reach you?',
    <>
      Through{' '}
      <a href={CONTACT_HREF} className={linkClass}>
        the contact section
      </a>{' '}
      of our website.
    </>,
  ],
] as const;

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-5xl md:text-6xl">Common questions</h1>
      <div className="mt-8">
        <Questions items={QUESTIONS.map(([question, answer]) => ({ question, answer }))} />
      </div>
    </div>
  );
}
