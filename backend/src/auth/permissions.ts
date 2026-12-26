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
  'dashboard:read': { owner: 'all', employee: 'all' },
  // Company-wide totals. Employees still see the price of each job.
  'dashboard:read_money': { owner: 'all' },

  'customers:read': { owner: 'all', employee: 'all', customer: 'own' },
  'customers:create': { owner: 'all', employee: 'all' },
  'customers:update': { owner: 'all', employee: 'all' },
  'customers:delete': { owner: 'all' },

  'employees:read': { owner: 'all', employee: 'all' },
  'employees:create': { owner: 'all' },
  'employees:update': { owner: 'all' },
  'employees:delete': { owner: 'all' },

  'contractors:read': { owner: 'all', employee: 'all', contractor: 'own' },
  'contractors:create': { owner: 'all' },
  'contractors:update': { owner: 'all' },
  'contractors:delete': { owner: 'all' },

  'jobs:read': { owner: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'jobs:create': { owner: 'all', employee: 'all' },
  'jobs:update': { owner: 'all', employee: 'all' },
  'jobs:update_status': { owner: 'all', employee: 'all', contractor: 'own' },
  'jobs:delete': { owner: 'all' },

  // "own" here means notes shared with the caller, on their own jobs.
  'job_notes:read': { owner: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'job_notes:create': { owner: 'all', employee: 'all' },
  'job_notes:update': { owner: 'all', employee: 'all' },
  'job_notes:delete': { owner: 'all' },

  // "own" here means the customer's invoices, once sent. Employees have no access.
  'invoices:read': { owner: 'all', customer: 'own' },
  'invoices:create': { owner: 'all' },
  'invoices:update': { owner: 'all' },
  'invoices:delete': { owner: 'all' },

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
