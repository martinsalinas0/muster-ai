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

/** What its owner can change. Only the details are ever shown to customers. */
export interface CompanySettings extends CompanyDetails {
  id: string;
  emailAdminsOnQuoteAnswer: boolean;
}

const UPDATABLE = {
  name: 'name',
  address: 'address',
  phone: 'phone',
  email: 'email',
  logo: 'logo',
  emailAdminsOnQuoteAnswer: 'email_admins_on_quote_answer',
};

const SETTINGS = 'id, name, address, phone, email, logo, email_admins_on_quote_answer AS "emailAdminsOnQuoteAnswer"';

// companies is the tenant root: its own id is the company_id.

export async function findDetails(db: Queryable, companyId: string): Promise<CompanyDetails | undefined> {
  const { rows } = await db.query<CompanyDetails>('SELECT name, address, phone, email, logo FROM companies WHERE id = $1', [
    companyId,
  ]);
  return rows[0];
}

export async function findSettings(db: Queryable, companyId: string): Promise<CompanySettings | undefined> {
  const { rows } = await db.query<CompanySettings>(`SELECT ${SETTINGS} FROM companies WHERE id = $1`, [companyId]);
  return rows[0];
}

export async function update(
  db: Queryable,
  companyId: string,
  input: UpdateCompanyInput,
): Promise<CompanySettings | undefined> {
  const { clause, values } = buildSet(UPDATABLE, input, 2);
  const { rows } = await db.query<CompanySettings>(
    `UPDATE companies SET ${clause} WHERE id = $1 RETURNING ${SETTINGS}`,
    [companyId, ...values],
  );
  return rows[0];
}

/** The public address where people ask for work. The code is empty until it is first turned on. */
export interface RequestLink {
  code: string | null;
  isOn: boolean;
}

const LINK = 'request_code AS code, request_link_on AS "isOn"';

export async function findRequestLink(db: Queryable, companyId: string, { forUpdate = false } = {}): Promise<RequestLink> {
  const { rows } = await db.query<RequestLink>(
    `SELECT ${LINK} FROM companies WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`,
    [companyId],
  );
  return rows[0]!;
}

export async function setRequestLink(db: Queryable, companyId: string, link: RequestLink): Promise<RequestLink> {
  const { rows } = await db.query<RequestLink>(
    `UPDATE companies SET request_code = $2, request_link_on = $3 WHERE id = $1 RETURNING ${LINK}`,
    [companyId, link.code, link.isOn],
  );
  return rows[0]!;
}
