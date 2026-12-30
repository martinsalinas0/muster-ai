import type { User } from './api';
import { isManager, isStaff } from './roles';

export interface HelpTopic {
  question: string;
  answer: string;
  /** Where to do it. */
  link?: { href: string; label: string };
}

export interface HelpGroup {
  title: string;
  topics: HelpTopic[];
}

const MANAGER_WORK: HelpTopic[] = [
  {
    question: 'How do I add a job?',
    answer:
      'On the Jobs page, press New job. Choose the customer, or add a new one there, and say what has to be done. You can leave the time and the people for later: a job without anyone on it shows up on your home page.',
    link: { href: '/jobs/new', label: 'New job' },
  },
  {
    question: 'How do I say who goes, and when?',
    answer:
      'Open the job and press Assign or Schedule. Muster warns you when someone is already booked or has the day off. To tell the customer, press Email the visit time.',
    link: { href: '/calendar', label: 'Calendar' },
  },
];

const MANAGER_MONEY: HelpTopic[] = [
  {
    question: 'How do I send a quote?',
    answer:
      'Create the quote, then press Email quote. The customer opens it from the email and accepts or declines it without a login. When they accept, Muster creates the job.',
    link: { href: '/quotes/new', label: 'New quote' },
  },
  {
    question: 'How do I send an invoice and record a payment?',
    answer:
      'Open the job and press Create invoice, then Email invoice. When the money arrives, open the invoice and press Record payment. A payment can be for a part of it.',
    link: { href: '/invoices', label: 'Invoices' },
  },
  {
    question: 'How do I remind someone to pay?',
    answer: 'Open an invoice that is past due and press Send reminder. Muster never sends one by itself.',
    link: { href: '/reports/owed', label: 'Who owes you' },
  },
  {
    question: 'I sent a wrong invoice. What now?',
    answer:
      'Until it is paid, press Edit and email it again. If it should not exist, press Void, which works while no payment is recorded. An invoice that was sent stays on record.',
  },
  {
    question: 'Where do I enter what a contractor gets?',
    answer: 'On the job, under Costs and profit, press Add contractor pay. Once the job is completed, it is listed as to pay.',
    link: { href: '/contractor-pay', label: 'Contractor pay' },
  },
];

const OWNER_PEOPLE: HelpTopic[] = [
  {
    question: 'How do I give someone a login?',
    answer:
      'Employees get one when you add them. For a customer or contractor, open them and press Give them a login. Muster does not email the password, so tell them yourself.',
    link: { href: '/employees', label: 'Employees' },
  },
  {
    question: 'Someone forgot their password. What do I do?',
    answer: 'They can press "Forgot your password?" on the login page. You can also open the person and press Send reset link.',
  },
  {
    question: 'Someone left the company. How do I turn off their login?',
    answer: 'Open the person and press Deactivate. They are logged out, and their old jobs stay as they are.',
  },
];

const MANAGER_PEOPLE: HelpTopic[] = [
  {
    question: 'What can my employees and contractors see?',
    answer:
      'Contractors see only the jobs they are on, and never a price. Employees see all jobs, but no quotes, invoices, or profit. On the Permissions page, you choose which of a customer’s details they see.',
    link: { href: '/permissions', label: 'Permissions' },
  },
];

const EMPLOYEE: HelpTopic[] = [
  {
    question: 'Where do I see my jobs?',
    answer: 'The calendar shows everyone’s jobs or one person’s. The route shows one person’s day in the order to drive it.',
    link: { href: '/route', label: 'Route' },
  },
  {
    question: 'Why can I not see a customer’s phone or address?',
    answer: 'Your company chooses which of a customer’s details employees see. Ask the owner or an admin.',
  },
];

const ON_THE_JOB: HelpTopic[] = [
  {
    question: 'How do I tell the customer that I am coming?',
    answer: 'Open the job and press On my way. The customer gets an email. The button appears from the day before the visit.',
  },
  {
    question: 'Something is wrong on the job. How do I tell the office?',
    answer: 'Open the job and press Report a problem. The customer does not see it.',
  },
  {
    question: 'How do I add photos?',
    answer: 'Open the job and go to Photos. Add them under "Customer can see" or "Customer can\'t see".',
  },
];

const CONTRACTOR: HelpTopic[] = [
  {
    question: 'Which jobs do I see?',
    answer: 'Only the ones you are on. If one is missing, ask the company that gave you the login.',
    link: { href: '/jobs', label: 'Jobs' },
  },
  {
    question: 'Where do I see what I get paid?',
    answer: 'On the Pay page, once the company has entered it. Muster only keeps track, so ask the company about the money itself.',
    link: { href: '/pay', label: 'Pay' },
  },
];

const CUSTOMER: HelpTopic[] = [
  {
    question: 'How do I ask for work?',
    answer: 'On the Requests page, press Request work and say what you need. The company then contacts you.',
    link: { href: '/requests/new', label: 'Request work' },
  },
  {
    question: 'How do I accept a quote?',
    answer: 'Open it and press Accept quote. Nothing is charged at that moment.',
    link: { href: '/quotes', label: 'Quotes' },
  },
  {
    question: 'How do I pay an invoice?',
    answer: 'You cannot pay in Muster. Pay the company the way you agreed, and it records the payment.',
    link: { href: '/invoices', label: 'Invoices' },
  },
  {
    question: 'How do I change or cancel a visit?',
    answer: 'Call or email the company that does the work. You can see the time of each visit on the Jobs page.',
    link: { href: '/jobs', label: 'Jobs' },
  },
];

const EVERYONE: HelpTopic[] = [
  {
    question: 'How do I change my password or login email?',
    answer:
      'On the Account page. A new email only counts once you open the link sent to it and enter your password, so a typing mistake cannot lock you out.',
    link: { href: '/account', label: 'Account' },
  },
  {
    question: 'How do I put Muster on my phone?',
    answer:
      'On an iPhone, open Muster in Safari, press Share, and choose Add to Home Screen. On Android, open it in Chrome, open the menu, and choose Add to Home screen or Install app. It then opens like an app, and still needs the internet.',
  },
];

/** The questions that make sense for this person. */
export function helpFor(user: User): HelpGroup[] {
  const account = { title: 'Your login and phone', topics: EVERYONE };
  if (isManager(user)) {
    return [
      { title: 'Jobs', topics: [...MANAGER_WORK, ...ON_THE_JOB] },
      { title: 'Money', topics: MANAGER_MONEY },
      { title: 'People', topics: [...(user.role === 'owner' ? OWNER_PEOPLE : []), ...MANAGER_PEOPLE] },
      account,
    ];
  }
  if (isStaff(user)) return [{ title: 'Jobs', topics: [...EMPLOYEE, ...ON_THE_JOB] }, account];
  if (user.role === 'contractor') return [{ title: 'Jobs and pay', topics: [...CONTRACTOR, ...ON_THE_JOB] }, account];
  return [{ title: 'Visits, quotes, and invoices', topics: CUSTOMER }, account];
}
