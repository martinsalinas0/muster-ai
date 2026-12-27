import type { Metadata } from 'next';
import type { StaticImageData } from 'next/image';
import Link from 'next/link';
import { buttonClass, linkClass } from '@/components/classes';
import { Picture } from './picture';
import calendar from './pictures/calendar.webp';
import home from './pictures/home.webp';
import invoice from './pictures/invoice.webp';
import phoneJob from './pictures/phone-job.webp';
import quote from './pictures/quote.webp';
import request from './pictures/request.webp';

export const metadata: Metadata = {
  title: { absolute: 'Muster by Prossfora: software for home service companies' },
  description:
    'Requests, quotes, schedule, crews, and invoices in one place, for plumbers, electricians, HVAC, roofers, and other home service companies.',
};

const PEOPLE = [
  {
    who: 'You, the owner',
    gets: 'Every job, customer, quote, and invoice, what each job made, and what needs attention today.',
  },
  { who: 'Your employees', gets: 'The calendar, the jobs, and the steps to tick off. No invoices and no profit.' },
  { who: 'Your contractors', gets: 'Only the jobs they are on. They never see what you charge.' },
  { who: 'Your customers', gets: 'Their own visits, quotes, and invoices. They can accept a quote without a login.' },
];

const STEPS: { title: string; text: string; picture: StaticImageData; alt: string; phone?: boolean }[] = [
  {
    title: 'A customer asks for work',
    text: 'Put your own link on your website or in a text message. What they need, where, and when suits them lands in your list. Nothing to copy off a voicemail.',
    picture: request,
    alt: 'A new request in Muster, with what the customer needs, their phone number, and their address.',
  },
  {
    title: 'You send a quote',
    text: 'Pick your saved services and parts, and email it. The customer opens it on their phone and accepts or declines. Accepting makes the job.',
    picture: quote,
    alt: 'A quote in Muster that is waiting for the customer to answer.',
  },
  {
    title: 'You put it on the calendar',
    text: 'Choose the day and who goes: one person or a whole crew. Muster warns you when someone is already booked or has the day off.',
    picture: calendar,
    alt: 'The month calendar in Muster, with jobs on their days.',
  },
  {
    title: 'The crew does the job',
    text: 'On their phone they get directions, who to call, and what to do. They tick off steps, add photos of the finished work, and tell the customer they are on the way.',
    picture: phoneJob,
    alt: 'A job in Muster on a phone, with its status, customer, time, and address.',
    phone: true,
  },
  {
    title: 'You get paid',
    text: 'Turn the job into an invoice and email it. See what is past due, send a reminder, and record the payment when it arrives.',
    picture: invoice,
    alt: 'An invoice in Muster that is past due, with buttons to record a payment or send a reminder.',
  },
];

export default function Page() {
  return (
    <>
      <section className="bg-charcoal text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 lg:grid-cols-[5fr_7fr] lg:py-20">
          <div>
            <h1 className="text-5xl leading-none md:text-7xl">Run every job from one place</h1>
            <p className="mt-5 max-w-prose text-xl text-stone-300">
              Muster is software for home service companies. It keeps your customers, schedule, crew, quotes, and
              invoices together, from the first call to the last payment.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link href="/request-access" className={buttonClass()}>
                Request access
              </Link>
              <Link
                href="/muster/pricing"
                className="font-semibold underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                See pricing
              </Link>
            </div>
          </div>
          <Picture
            first
            src={home}
            sizes="(min-width: 64rem) 42rem, 100vw"
            alt="The home page of Muster, with counts of new, scheduled, and late jobs, and a list of what needs attention."
          />
        </div>
      </section>

      <section aria-labelledby="who" className="mx-auto max-w-6xl px-5 py-14">
        <h2 id="who" className="text-4xl md:text-5xl">
          Who it is for
        </h2>
        <p className="mt-3 max-w-prose text-lg">
          Plumbers, electricians, HVAC, roofers, landscapers, cleaners, and anyone else who sends people to a
          customer&apos;s door. Everyone gets their own login and sees only what they need.
        </p>
        <dl className="mt-8 border-t-2 border-charcoal">
          {PEOPLE.map(({ who, gets }) => (
            <div key={who} className="grid gap-x-8 gap-y-1 border-b border-stone-300 py-4 md:grid-cols-[14rem_1fr]">
              <dt className="text-lg font-semibold">{who}</dt>
              <dd className="max-w-prose text-lg">{gets}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="steps" className="border-t-2 border-stone-200">
        <div className="mx-auto max-w-6xl px-5 py-14">
          <h2 id="steps" className="text-4xl md:text-5xl">
            One job, start to finish
          </h2>
          <ol className="mt-10 space-y-14">
            {STEPS.map(({ title, text, picture, alt, phone }, i) => (
              <li key={title} className="grid items-center gap-x-12 gap-y-5 lg:grid-cols-[2fr_3fr]">
                <div>
                  <h3 className="font-display text-3xl font-bold">
                    <span className="text-orange-700">{i + 1}.</span> {title}
                  </h3>
                  <p className="mt-2 max-w-prose text-lg">{text}</p>
                </div>
                {phone ? (
                  <div className="mx-auto w-64">
                    <Picture phone src={picture} alt={alt} sizes="16rem" />
                  </div>
                ) : (
                  <Picture src={picture} alt={alt} />
                )}
              </li>
            ))}
          </ol>
          <p className="mt-12 text-lg">
            There is more than this.{' '}
            <Link href="/muster/features" className={linkClass}>
              See everything it does
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
