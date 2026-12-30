import type { Metadata } from 'next';
import Link from 'next/link';
import { linkClass } from '@/components/classes';
import { CONTACT_HREF } from '@/lib/site';
import { LegalPage, type LegalSection } from '../legal-page';
import { MakerLink } from '../maker-link';

export const metadata: Metadata = {
  title: { absolute: 'Terms | Muster by JD SalCo' },
  description: 'The rules for using Muster: your account, your records, and what we do and do not promise.',
};

const SECTIONS: LegalSection[] = [
  {
    title: 'The agreement',
    body: [
      <>
        These are the rules for using Muster, which is made by <MakerLink className={linkClass} />. By using it, you agree to
        them. If you set up a company, you agree for that company and must be allowed to do so.
      </>,
    ],
  },
  {
    title: 'Your account',
    body: [
      [
        'Companies join by invitation, after asking for access.',
        'Keep your password to yourself. You are responsible for what is done with your login.',
        'An owner decides who else in the company gets a login, and should turn off the login of someone who leaves.',
        'Tell us quickly if you think someone else got in.',
      ],
    ],
  },
  {
    title: 'Your records',
    body: [
      'What you put into Muster stays yours. You let us store it, show it, and send it only as needed to run Muster for you.',
      <>
        You must be allowed to keep the information you enter about your customers and workers. The{' '}
        <Link href="/muster/privacy" className={linkClass}>
          privacy page
        </Link>{' '}
        says what we do with it. Owners and admins can download customers, invoices, and payments at any time. Keep your own
        copy of what you cannot do without.
      </>,
    ],
  },
  {
    title: 'What is not allowed',
    body: [
      [
        'Breaking the law, or helping someone else to.',
        'Emailing people who have nothing to do with your work.',
        'Trying to see another company’s records, or to get around a limit or a login.',
        'Uploading anything harmful, or anything you have no right to share.',
        'Putting so much load on Muster that it stops working for others.',
      ],
    ],
  },
  {
    title: 'Your work is yours',
    body: [
      'Muster helps you keep track. The agreement for a job is between a company and its customer, and JD SalCo is no part of it. You are responsible for your prices, your taxes, your licenses, and for checking that what you send is right.',
      'Muster moves no money. Recording a payment only notes that you received or made it.',
    ],
  },
  {
    title: 'Price',
    body: [
      'Nothing is charged for Muster today, and the prices on the pricing page may change. We will tell you before you have to pay for anything, and you can stop instead.',
    ],
  },
  {
    title: 'What we do not promise',
    body: [
      'Muster is offered as it is. We work to keep it running and correct, but we cannot promise that it is always available, free of mistakes, or right for every company. As far as the law allows, JD SalCo is not responsible for lost profit, lost work, or lost records that come from using it or from not being able to.',
    ],
  },
  {
    title: 'Ending it',
    body: [
      'You can stop using Muster at any time. We can close an account that breaks these rules or puts others at risk. When we can, we tell you first and give you time to download your records.',
    ],
  },
  {
    title: 'Changes and questions',
    body: [
      <>
        When these terms change, so does the date at the top. If you have a question,{' '}
        <a href={CONTACT_HREF} className={linkClass}>
          contact JD SalCo
        </a>
        .
      </>,
    ],
  },
];

export default function Page() {
  return <LegalPage title="Terms" updated="December 30, 2026" sections={SECTIONS} />;
}
