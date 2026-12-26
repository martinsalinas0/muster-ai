import type { Queryable } from '../../db/pool.ts';
import { buildSet } from '../../lib/sql.ts';
import type { UpdateCompanyInput } from './company.schemas.ts';

/** How a company appears on its invoices. */
export interface CompanyDetails {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  /** A small PNG as a data URL. */
  logo: string | null;
}

const UPDATABLE = { name: 'name', address: 'address', phone: 'phone', email: 'email', logo: 'logo' };

// companies is the tenant root: its own id is the company_id.

export async function findDetails(db: Queryable, companyId: string): Promise<CompanyDetails | undefined> {
  const { rows } = await db.query<CompanyDetails>('SELECT name, address, phone, email, logo FROM companies WHERE id = $1', [
    companyId,
  ]);
  return rows[0];
}

export async function update(
  db: Queryable,
  companyId: string,
  input: UpdateCompanyInput,
): Promise<(CompanyDetails & { id: string }) | undefined> {
  const { clause, values } = buildSet(UPDATABLE, input, 2);
  const { rows } = await db.query<CompanyDetails & { id: string }>(
    `UPDATE companies SET ${clause} WHERE id = $1 RETURNING id, name, address, phone, email, logo`,
    [companyId, ...values],
  );
  return rows[0];
}
