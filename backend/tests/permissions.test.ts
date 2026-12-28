import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, scopeFor, type Permission } from '../src/auth/permissions.ts';
import { ROLES, type Role } from '../src/auth/roles.ts';

// The approved permissions table, written out independently of the code.
const EXPECTED: Record<Permission, Record<Role, 'all' | 'own' | null>> = {
  'dashboard:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'dashboard:read_money': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'customers:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: 'own' },
  'customers:create': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'customers:update': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'customers:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'customer_places:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: 'own' },
  'customer_places:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'employees:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'customer_access:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'employees:create': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'employees:update': { owner: 'all', admin: null, employee: null, contractor: null, customer: null },
  'employees:delete': { owner: 'all', admin: null, employee: null, contractor: null, customer: null },
  'employees:set_role': { owner: 'all', admin: null, employee: null, contractor: null, customer: null },
  'contractors:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'contractors:create': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'contractors:update': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'contractors:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'jobs:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'jobs:create': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'jobs:update': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'jobs:update_status': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'jobs:email_visit': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'jobs:email_on_the_way': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'jobs:email_report': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'job_costs:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'jobs:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'job_notes:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'job_notes:create': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'job_notes:update': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'job_notes:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'job_problems:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'job_problems:create': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'job_problems:resolve': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'customer_photos:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'customer_photos:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'job_photos:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'job_photos:create': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'job_photos:change': { owner: 'all', admin: 'all', employee: 'own', contractor: 'own', customer: null },
  'job_photos:attach': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'contractor_papers:read': { owner: 'all', admin: 'all', employee: null, contractor: 'own', customer: null },
  'contractor_papers:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'contractor_pay:read': { owner: 'all', admin: 'all', employee: null, contractor: 'own', customer: null },
  'contractor_pay:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'days_off:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'days_off:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'routes:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'routes:change': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'exports:read': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'checklists:read': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'checklists:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'job_checklist:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'job_checklist:change': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'job_checklist:tick': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'equipment:read': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'equipment:edit': { owner: 'all', admin: 'all', employee: 'all', contractor: 'own', customer: null },
  'equipment:attach': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'equipment:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'job_supplies:manage': { owner: 'all', admin: 'all', employee: 'all', contractor: null, customer: null },
  'price_list:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'invoices:read': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: 'own' },
  'invoices:create': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'invoices:update': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'invoices:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'quotes:read': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: 'own' },
  'quotes:create': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'quotes:update': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'quotes:delete': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'quotes:answer': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: 'own' },
  'work_requests:read': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: 'own' },
  'work_requests:create': { owner: null, admin: null, employee: null, contractor: null, customer: 'own' },
  'work_requests:manage': { owner: 'all', admin: 'all', employee: null, contractor: null, customer: null },
  'work_requests:manage_link': { owner: 'all', admin: null, employee: null, contractor: null, customer: null },
  'users:manage_login': { owner: 'all', admin: null, employee: null, contractor: null, customer: null },
  'users:rename_self': { owner: 'own', admin: null, employee: null, contractor: null, customer: null },
  'company:update': { owner: 'all', admin: null, employee: null, contractor: null, customer: null },
};

describe('permissions table', () => {
  it('covers exactly the approved permissions', () => {
    expect([...ALL_PERMISSIONS].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const permission of Object.keys(EXPECTED) as Permission[]) {
    it(`matches the approved table for ${permission}`, () => {
      for (const role of ROLES) {
        expect(scopeFor(role, permission), `${role} ${permission}`).toBe(EXPECTED[permission][role]);
      }
    });
  }
});
