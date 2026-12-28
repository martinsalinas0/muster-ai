import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'Features | Muster by JD SalCo' },
  description: 'What Muster does for home service companies: jobs, schedule, customers, quotes, invoices, crews, and reports.',
};

const GROUPS = [
  {
    title: 'Jobs and schedule',
    items: [
      ['Calendar', 'See the day, week, or month, for everyone or for one person.'],
      ['Routes', 'Put one person’s stops for the day in order, and open the trip in Google Maps.'],
      ['Crews', 'Put several employees and contractors on one job.'],
      ['Warnings', 'Know when someone is booked twice or has the day off, before you save.'],
      ['Repeat visits', 'Finish a yearly service and the next one is already made.'],
      ['Callbacks', 'Book a return visit to put a job right, and see how often that happens and what it costs you.'],
      ['Problems', 'Anyone on a job can tell the office what is wrong, and it stays on your home page until it is sorted.'],
      ['Checklists', 'Save the steps for work you do often, and add them to a job.'],
      ['Shopping list', 'Add what each job needs, and see everything to buy or load for the week in one list.'],
      ['History', 'See who changed what on a job, and when.'],
    ],
  },
  {
    title: 'Customers',
    items: [
      ['Several addresses', 'A landlord with six rentals is one customer with six places, each with its own jobs.'],
      ['How to get in', 'Keep the gate code and the person to call with the address, for the crew only.'],
      ['Equipment', 'Record the make, model, serial number, and warranty of what you service.'],
      ['Work requests', 'Take requests through your own link, or from a customer who is logged in.'],
      ['Job reports', 'When a job is done, email the customer a link to the photos and notes you chose to share.'],
      ['Visit emails', 'Tell a customer when you are coming, and that you are on the way.'],
    ],
  },
  {
    title: 'Money',
    items: [
      ['Price list', 'Save your services and parts once, and pick them on every quote and invoice.'],
      ['Quotes', 'Customers accept or decline from the email. Accepting makes the job.'],
      ['Invoices', 'Take deposits, record payments, send reminders, and see what is past due.'],
      ['Statements', 'Send one customer everything they still owe on one page.'],
      ['Reports', 'See what you billed, what came in, who owes you, who did the work, and which quotes got a yes.'],
      ['Profit', 'Add what a job cost you, and see which jobs and customers made money.'],
      ['Contractor pay', 'Set what each contractor gets for a job, see what you owe, and mark it as paid. They see their own.'],
      ['Files for your accountant', 'Download invoices, payments, and customers as spreadsheets.'],
    ],
  },
  {
    title: 'Your team',
    items: [
      ['Your rules', 'Choose whether employees and contractors see a customer’s phone, email, and address.'],
      ['Admins', 'Let someone you trust help run the company, without giving away your own login.'],
      ['Contractor paperwork', 'Keep insurance and licenses together, and see what is about to run out.'],
      ['Photos', 'The crew adds pictures of the work, and each one is shared with the customer or kept private.'],
      ['Phones', 'It works in the browser of any phone, tablet, or computer. There is nothing to install.'],
    ],
  },
] as const;

export default function Page() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="text-5xl md:text-6xl">What Muster does</h1>
      <p className="mt-3 max-w-prose text-xl text-stone-600">
        Everything between a customer calling and the money arriving.
      </p>
      {GROUPS.map(({ title, items }) => (
        <section key={title} aria-label={title} className="mt-12">
          <h2 className="border-b-2 border-charcoal pb-2 text-3xl">{title}</h2>
          <dl className="grid gap-x-10 md:grid-cols-2">
            {items.map(([name, text]) => (
              <div key={name} className="border-b border-stone-300 py-4">
                <dt className="text-lg font-semibold">{name}</dt>
                <dd className="text-lg text-stone-700">{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
