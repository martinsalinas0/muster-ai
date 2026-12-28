import type { Role } from './roles.ts';

/**
 * Who may do what. "all" means every record in the caller's company.
 * "own" means only records linked to the caller's user (their customer or
 * contractor record, or jobs where they are the customer or contractor).
 * A role missing from an entry may never perform that action (403).
 * Records outside an "own" scope are reported as 404, not 403.
 */
export type Scope = 'all' | 'own';

const PERMISSIONS = {
  'dashboard:read': { owner: 'all', admin: 'all', employee: 'all' },
  // Company-wide totals. Employees still see the price of each job.
  'dashboard:read_money': { owner: 'all', admin: 'all' },

  'customers:read': { owner: 'all', admin: 'all', employee: 'all', customer: 'own' },
  'customers:create': { owner: 'all', admin: 'all' },
  'customers:update': { owner: 'all', admin: 'all' },
  'customers:delete': { owner: 'all', admin: 'all' },

  // Where a customer has work done. Employees get none unless they may see addresses.
  'customer_places:read': { owner: 'all', admin: 'all', employee: 'all', customer: 'own' },
  'customer_places:manage': { owner: 'all', admin: 'all' },

  // Which parts of a customer employees and contractors see, besides the name.
  'customer_access:manage': { owner: 'all', admin: 'all' },

  'employees:read': { owner: 'all', admin: 'all', employee: 'all' },
  'employees:create': { owner: 'all', admin: 'all' },
  'employees:update': { owner: 'all' },
  'employees:delete': { owner: 'all' },
  // Makes an employee an admin, or an employee again.
  'employees:set_role': { owner: 'all' },

  'contractors:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  'contractors:create': { owner: 'all', admin: 'all' },
  'contractors:update': { owner: 'all', admin: 'all' },
  'contractors:delete': { owner: 'all', admin: 'all' },

  // Licenses, insurance, and W-9s. "own" is the contractor's own, to look at.
  'contractor_papers:read': { owner: 'all', admin: 'all', contractor: 'own' },
  'contractor_papers:manage': { owner: 'all', admin: 'all' },

  // What contractors are owed and were paid for jobs. "own" is the contractor's own, to look at.
  'contractor_pay:read': { owner: 'all', admin: 'all', contractor: 'own' },
  'contractor_pay:manage': { owner: 'all', admin: 'all' },

  // When employees and contractors are away. Never why.
  'days_off:read': { owner: 'all', admin: 'all', employee: 'all' },
  'days_off:manage': { owner: 'all', admin: 'all' },

  // The order one person drives to their jobs in. "own" is the contractor's own day.
  'routes:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  'routes:change': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },

  // Files for the accountant: invoices, payments, and customers.
  'exports:read': { owner: 'all', admin: 'all' },

  'jobs:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'jobs:create': { owner: 'all', admin: 'all', employee: 'all' },
  'jobs:update': { owner: 'all', admin: 'all', employee: 'all' },
  'jobs:update_status': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  // Emailing the customer the visit time, and that someone is on the way.
  'jobs:email_visit': { owner: 'all', admin: 'all', employee: 'all' },
  'jobs:email_on_the_way': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  // Emailing the customer a link to what was done.
  'jobs:email_report': { owner: 'all', admin: 'all', employee: 'all' },
  // What a job cost the company, and so what it made.
  'job_costs:manage': { owner: 'all', admin: 'all' },
  'jobs:delete': { owner: 'all', admin: 'all' },

  // "own" here means notes shared with the caller, on their own jobs.
  'job_notes:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'job_notes:create': { owner: 'all', admin: 'all', employee: 'all' },
  'job_notes:update': { owner: 'all', admin: 'all', employee: 'all' },
  'job_notes:delete': { owner: 'all', admin: 'all' },

  // Telling the office that something is wrong. "own" here means what the caller reported, on their own jobs.
  'job_problems:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  'job_problems:create': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  'job_problems:resolve': { owner: 'all', admin: 'all', employee: 'all' },

  // Photos in a customer's profile, which customers and contractors never open.
  'customer_photos:read': { owner: 'all', admin: 'all', employee: 'all' },
  'customer_photos:manage': { owner: 'all', admin: 'all' },

  // On their own jobs, customers see only the photos shared with them.
  'job_photos:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'job_photos:create': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  // "own" here means the photos the caller added.
  'job_photos:change': { owner: 'all', admin: 'all', employee: 'own', contractor: 'own' },
  // Choosing which profile photos the people on a job see.
  'job_photos:attach': { owner: 'all', admin: 'all' },

  // Saved lists of steps. They are copied onto jobs.
  'checklists:read': { owner: 'all', admin: 'all', employee: 'all' },
  'checklists:manage': { owner: 'all', admin: 'all' },
  'job_checklist:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  // Adding and removing steps, not ticking them.
  'job_checklist:change': { owner: 'all', admin: 'all', employee: 'all' },
  'job_checklist:tick': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  // "own" here means a customer's own equipment, and for contractors what is linked to their jobs.
  'equipment:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'equipment:edit': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own' },
  // Choosing which equipment a job is about, which shows it to the contractor.
  'equipment:attach': { owner: 'all', admin: 'all' },
  'equipment:delete': { owner: 'all', admin: 'all' },

  // What has to be bought or brought for a job. It has no prices.
  'job_supplies:manage': { owner: 'all', admin: 'all', employee: 'all' },

  // Services and parts with their usual prices, for invoices and quotes.
  'price_list:manage': { owner: 'all', admin: 'all' },

  // "own" here means the customer's invoices, once sent. Employees have no access.
  'invoices:read': { owner: 'all', admin: 'all', customer: 'own' },
  'invoices:create': { owner: 'all', admin: 'all' },
  'invoices:update': { owner: 'all', admin: 'all' },
  'invoices:delete': { owner: 'all', admin: 'all' },

  // "own" here means the customer's quotes, once sent. Employees have no access.
  'quotes:read': { owner: 'all', admin: 'all', customer: 'own' },
  'quotes:create': { owner: 'all', admin: 'all' },
  'quotes:update': { owner: 'all', admin: 'all' },
  'quotes:delete': { owner: 'all', admin: 'all' },
  // Accept or decline. Owners and admins do it for a customer who answered in person.
  'quotes:answer': { owner: 'all', admin: 'all', customer: 'own' },

  // "own" here means what the customer asked for. Employees have no access.
  'work_requests:read': { owner: 'all', admin: 'all', customer: 'own' },
  'work_requests:create': { customer: 'own' },
  // Answering and deleting them.
  'work_requests:manage': { owner: 'all', admin: 'all' },
  // Turning the public link on or off, or replacing it.
  'work_requests:manage_link': { owner: 'all' },

  // Other people's logins in the company, never an owner's.
  'users:manage_login': { owner: 'all' },
  // Everyone else's name is kept on their employee, contractor, or customer record.
  'users:rename_self': { owner: 'own' },

  'company:update': { owner: 'all' },
} as const satisfies Record<string, Partial<Record<Role, Scope>>>;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** The scope a role has for a permission, or null if it has none. */
export function scopeFor(role: Role, permission: Permission): Scope | null {
  const entry: Partial<Record<Role, Scope>> = PERMISSIONS[permission];
  return entry[role] ?? null;
}
