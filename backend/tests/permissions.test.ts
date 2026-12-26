import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, scopeFor, type Permission } from '../src/auth/permissions.ts';
import { ROLES, type Role } from '../src/auth/roles.ts';

// The approved permissions table, written out independently of the code.
const EXPECTED: Record<Permission, Record<Role, 'all' | 'own' | null>> = {
  'dashboard:read': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'dashboard:read_money': { owner: 'all', employee: null, contractor: null, customer: null },
  'customers:read': { owner: 'all', employee: 'all', contractor: null, customer: 'own' },
  'customers:create': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'customers:update': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'customers:delete': { owner: 'all', employee: null, contractor: null, customer: null },
  'employees:read': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'employees:create': { owner: 'all', employee: null, contractor: null, customer: null },
  'employees:update': { owner: 'all', employee: null, contractor: null, customer: null },
  'employees:delete': { owner: 'all', employee: null, contractor: null, customer: null },
  'contractors:read': { owner: 'all', employee: 'all', contractor: 'own', customer: null },
  'contractors:create': { owner: 'all', employee: null, contractor: null, customer: null },
  'contractors:update': { owner: 'all', employee: null, contractor: null, customer: null },
  'contractors:delete': { owner: 'all', employee: null, contractor: null, customer: null },
  'jobs:read': { owner: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'jobs:create': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'jobs:update': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'jobs:update_status': { owner: 'all', employee: 'all', contractor: 'own', customer: null },
  'jobs:delete': { owner: 'all', employee: null, contractor: null, customer: null },
  'job_notes:read': { owner: 'all', employee: 'all', contractor: 'own', customer: 'own' },
  'job_notes:create': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'job_notes:update': { owner: 'all', employee: 'all', contractor: null, customer: null },
  'job_notes:delete': { owner: 'all', employee: null, contractor: null, customer: null },
  'invoices:read': { owner: 'all', employee: null, contractor: null, customer: 'own' },
  'invoices:create': { owner: 'all', employee: null, contractor: null, customer: null },
  'invoices:update': { owner: 'all', employee: null, contractor: null, customer: null },
  'invoices:delete': { owner: 'all', employee: null, contractor: null, customer: null },
  'users:manage_login': { owner: 'all', employee: null, contractor: null, customer: null },
  'users:rename_self': { owner: 'own', employee: null, contractor: null, customer: null },
  'company:update': { owner: 'all', employee: null, contractor: null, customer: null },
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
