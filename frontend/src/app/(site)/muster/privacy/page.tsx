import type { Metadata } from 'next';
import { linkClass } from '@/components/classes';
import { CONTACT_HREF } from '@/lib/site';
import { LegalPage, type LegalSection } from '../legal-page';
import { MakerLink } from '../maker-link';

export const metadata: Metadata = {
  title: { absolute: 'Privacy | Muster by JD SalCo' },
  description: 'What Muster keeps about people, who can see it, and who to ask about it.',
};

const contact = (
  <a href={CONTACT_HREF} className={linkClass}>
    contact JD SalCo
  </a>
);

const SECTIONS: LegalSection[] = [
  {
    title: 'Who this is about',
    body: [
      <>
        Muster is software made by <MakerLink className={linkClass} />. Home service companies use it to run their work.
      </>,
      'Each company decides what it writes down about its customers, employees, and contractors. We keep those records for the company. If you are a customer or a worker of a company that uses Muster, ask that company first about your records.',
    ],
  },
  {
    title: 'What Muster keeps',
    body: [
      [
        'People: names, business names, phone numbers, email addresses, and addresses.',
        'Work: jobs, visit times, notes, photos, equipment, how to get into a building, quotes, invoices, and which payments were received and how.',
        'Workers: job titles, trades, days off, what contractors are owed and were paid, and a contractor’s license and insurance papers.',
        'Logins: an email address and a scrambled form of the password, which nobody can read back.',
        'Requests: what you type when you ask a company for work, or ask to use Muster.',
      ],
      'Muster refuses card numbers in the place for a payment’s reference, takes no payments, and has no place for a Social Security number. Please do not type either into a note.',
    ],
  },
  {
    title: 'What it is used for',
    body: [
      'To show each company its own records, to send the emails a company asks for, such as an invoice or a visit time, and to keep logins safe. To stop abuse, the service counts how many requests come from one internet address for a short time.',
      'Muster has no ads and no tracking of visitors, and we do not sell anyone’s information.',
    ],
  },
  {
    title: 'Who can see it',
    body: [
      [
        'The company that wrote it down. Its owner and admins see everything, and decide what their employees and contractors see of a customer.',
        'Customers and contractors with a login, who see their own jobs and what was shared with them.',
        'Anyone who has a private link to a quote, invoice, or job report. Do not pass such a link on.',
        'JD SalCo, only when it is needed to keep Muster running, to fix a problem, or because the law requires it. We also read requests to use Muster.',
      ],
      'One company never sees another company’s records.',
    ],
  },
  {
    title: 'Other companies that help run it',
    body: [
      'These keep or carry information for us so that Muster works:',
      [
        'Neon, for the database.',
        'Cloudflare, for photos and files.',
        'Resend, for sending emails.',
        'Render, for the computers Muster runs on.',
      ],
      'When you press a button for directions, the address opens in Apple Maps or Google Maps, and their own rules apply there.',
    ],
  },
  {
    title: 'Cookies',
    body: [
      'Muster uses one cookie. It keeps you logged in for up to 30 days after you last used it, and logging out ends it. Your browser also remembers which parts of the menu you left open. Neither follows you to other websites.',
    ],
  },
  {
    title: 'How long it is kept',
    body: [
      'A company’s records stay until the company deletes them or asks us to. Some records, such as an invoice that was sent, can be cancelled but not deleted in the app. Copies made for safety can last a little longer.',
    ],
  },
  {
    title: 'Seeing, correcting, or deleting your information',
    body: [
      'If a company keeps records about you, ask that company. It can correct them, and delete what it no longer needs.',
      <>If you run a company that uses Muster, or asked to use it, {contact}. Depending on where you live, the law may give you more rights.</>,
    ],
  },
  {
    title: 'Children',
    body: ['Muster is for companies and their customers. It is not meant for children under 13.'],
  },
  {
    title: 'Changes and questions',
    body: [
      <>When this page changes, so does the date at the top. If anything here is unclear, {contact}.</>,
    ],
  },
];

export default function Page() {
  return <LegalPage title="Privacy" updated="December 30, 2026" sections={SECTIONS} />;
}
