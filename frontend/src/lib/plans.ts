/**
 * The plans on the pricing page. The prices and what each one includes are
 * placeholders: nothing is charged, and the app does not limit anyone by plan.
 */
export const PLANS = [
  {
    id: 'personal',
    name: 'Muster Personal',
    price: 0,
    who: 'For one person on their own.',
    includes: ['Customers and their places', 'Calendar and jobs', 'Quotes and invoices', 'Photos and notes on every job'],
    action: 'Try Personal',
  },
  {
    id: 'pro',
    name: 'Muster Pro',
    price: 30,
    who: 'For a company with a crew.',
    includes: [
      'Everything in Personal',
      'Logins for employees, contractors, and customers',
      'Crews, days off, and double-booking warnings',
      'Checklists and equipment records',
      'Work requests from your own link',
    ],
    action: 'Request Pro',
  },
  {
    id: 'enterprise',
    name: 'Muster Enterprise',
    price: 100,
    who: 'For a bigger company with an office.',
    includes: [
      'Everything in Pro',
      'Admins who help run the company',
      'Job costs and the profit report',
      'Contractor paperwork and what is about to expire',
      'Files for your accountant',
    ],
    action: 'Request Enterprise',
  },
] as const;

export type PlanId = (typeof PLANS)[number]['id'];

export const planOf = (id: PlanId) => PLANS.find((plan) => plan.id === id)!;

/** The plan in a page address, or none if it makes no sense. */
export const readPlan = (value: unknown): PlanId | '' => PLANS.find(({ id }) => id === value)?.id ?? '';
