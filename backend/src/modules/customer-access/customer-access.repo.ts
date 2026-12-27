import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

export type LimitedRole = 'employee' | 'contractor';

/** The parts of a customer that can be switched on for a role. The name always shows. */
export interface CustomerAccess {
  phone: boolean;
  email: boolean;
  address: boolean;
  notes: boolean;
}

const PARTS = ['phone', 'email', 'address', 'notes'] as const;

export const DEFAULTS: Readonly<Record<LimitedRole, CustomerAccess>> = {
  employee: { phone: false, email: false, address: false, notes: false },
  contractor: { phone: true, email: false, address: false, notes: false },
};

export async function findAll(db: Queryable, companyId: string): Promise<Record<LimitedRole, CustomerAccess>> {
  const { rows } = await tenantQuery<CustomerAccess & { role: LimitedRole }>(
    db,
    companyId,
    'SELECT role, phone, email, address, notes FROM customer_access WHERE company_id = $1',
  );
  const found = { ...DEFAULTS };
  for (const { role, ...access } of rows) found[role] = access;
  return found;
}

/** Changes only the given parts, so two people changing different switches both succeed. */
export async function save(db: Queryable, companyId: string, role: LimitedRole, change: Partial<CustomerAccess>) {
  const all = { ...DEFAULTS[role], ...change };
  const changed = PARTS.filter((part) => change[part] !== undefined);
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO customer_access (company_id, role, phone, email, address, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (company_id, role) DO UPDATE SET ${changed.map((part) => `${part} = EXCLUDED.${part}`).join(', ')}`,
    [role, ...PARTS.map((part) => all[part])],
  );
}
