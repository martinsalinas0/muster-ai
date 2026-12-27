import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';

export interface StatementCustomer {
  id: string;
  name: string;
  address: string | null;
  email: string | null;
}

export interface StatementLine {
  id: string;
  number: number;
  jobTitle: string | null;
  /** Dates without a time, such as 2027-01-31. */
  issuedOn: string;
  dueOn: string;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  isPastDue: boolean;
}

export async function findCustomer(
  db: Queryable,
  companyId: string,
  id: string,
  options: { forUpdate?: boolean } = {},
): Promise<StatementCustomer | undefined> {
  const { rows } = await tenantQuery<StatementCustomer>(
    db,
    companyId,
    `SELECT id, name, email,
            NULLIF(concat_ws(', ', address_line1, address_line2, city, NULLIF(concat_ws(' ', state, postal_code), '')), '') AS address
     FROM customers WHERE company_id = $1 AND id = $2${options.forUpdate ? ' FOR UPDATE' : ''}`,
    [id],
  );
  return rows[0];
}

/** Every invoice the customer was sent and has not fully paid, the oldest debt first. */
export async function listOwed(db: Queryable, companyId: string, customerId: string, timeZone: string): Promise<StatementLine[]> {
  // If the job was moved to another customer, its title must not show on this one's statement.
  const { rows } = await tenantQuery<StatementLine>(
    db,
    companyId,
    `SELECT i.id, i.number, j.title AS "jobTitle", i.issued_on::text AS "issuedOn", i.due_on::text AS "dueOn",
            i.total_cents AS "totalCents", i.paid_cents AS "paidCents", i.total_cents - i.paid_cents AS "owedCents",
            i.due_on < (now() AT TIME ZONE $3::text)::date AS "isPastDue"
     FROM invoices i
     LEFT JOIN jobs j ON j.company_id = i.company_id AND j.id = i.job_id AND j.customer_id = i.customer_id
     WHERE i.company_id = $1 AND i.customer_id = $2 AND i.status = 'sent' AND i.total_cents > i.paid_cents
     ORDER BY i.due_on, i.number`,
    [customerId, timeZone],
  );
  return rows;
}
