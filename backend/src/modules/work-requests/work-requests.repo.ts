import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { placeLabel } from '../../lib/addresses.ts';
import type { NameParts } from '../../lib/names.ts';
import { offsetOf } from '../../lib/pagination.ts';
import type { CreateWorkRequestInput, ListWorkRequestsInput, WorkRequestStatus } from './work-requests.schemas.ts';

export interface WorkRequest extends NameParts {
  id: string;
  name: string;
  customerId: string | null;
  customerName: string | null;
  fromCustomer: boolean;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  /** The place the customer picked. */
  placeId: string | null;
  placeLabel: string | null;
  description: string;
  preferredTime: string | null;
  status: WorkRequestStatus;
  jobId: string | null;
  jobTitle: string | null;
  quoteId: string | null;
  quoteNumber: number | null;
  createdAt: Date;
}

/** Restricts a query to the requests of the caller's own customer record. */
export type Visibility = { ownUserId?: string };

const SELECT = `
  SELECT r.id, r.name, r.first_name AS "firstName", r.last_name AS "lastName", r.business_name AS "businessName",
         r.customer_id AS "customerId", c.name AS "customerName", r.from_customer AS "fromCustomer",
         r.email, r.phone, r.address_line1 AS "addressLine1", r.address_line2 AS "addressLine2",
         r.city, r.state, r.postal_code AS "postalCode", r.place_id AS "placeId",
         CASE WHEN p.id IS NOT NULL THEN ${placeLabel('p')} END AS "placeLabel",
         r.description, r.preferred_time AS "preferredTime", r.status,
         r.job_id AS "jobId", j.title AS "jobTitle", r.quote_id AS "quoteId", q.number AS "quoteNumber",
         r.created_at AS "createdAt"`;

const FROM = `
  FROM work_requests r
  LEFT JOIN customers c ON c.company_id = r.company_id AND c.id = r.customer_id
  LEFT JOIN customer_places p ON p.company_id = r.company_id AND p.id = r.place_id
  LEFT JOIN jobs j ON j.company_id = r.company_id AND j.id = r.job_id
  LEFT JOIN quotes q ON q.company_id = r.company_id AND q.id = r.quote_id`;

export async function list(db: Queryable, companyId: string, q: ListWorkRequestsInput, vis: Visibility) {
  const where = ['r.company_id = $1'];
  const params: unknown[] = [];
  if (vis.ownUserId) {
    params.push(vis.ownUserId);
    where.push(`c.user_id = $${params.length + 1}`);
  }
  if (q.status) {
    params.push(q.status);
    where.push(`r.status = $${params.length + 1}`);
  }
  const whereSql = where.join(' AND ');
  const count = await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n ${FROM} WHERE ${whereSql}`, params);
  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<WorkRequest>(
    db,
    companyId,
    `${SELECT} ${FROM} WHERE ${whereSql}
     ORDER BY r.created_at DESC, r.id DESC LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: count.rows[0]!.n };
}

export async function findById(
  db: Queryable,
  companyId: string,
  id: string,
  vis: Visibility = {},
  { forUpdate = false } = {},
): Promise<WorkRequest | undefined> {
  const { rows } = await tenantQuery<WorkRequest>(
    db,
    companyId,
    `${SELECT} ${FROM} WHERE r.company_id = $1 AND r.id = $2 ${vis.ownUserId ? 'AND c.user_id = $3' : ''}
     ${forUpdate ? 'FOR UPDATE OF r' : ''}`,
    vis.ownUserId ? [id, vis.ownUserId] : [id],
  );
  return rows[0];
}

type Contact = NameParts &
  Pick<WorkRequest, 'email' | 'phone' | 'addressLine1' | 'addressLine2' | 'city' | 'state' | 'postalCode'>;

export async function insertFromLink(
  db: Queryable,
  companyId: string,
  r: Contact & Pick<WorkRequest, 'description' | 'preferredTime'>,
): Promise<string> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO work_requests
       (company_id, first_name, last_name, business_name, email, phone,
        address_line1, address_line2, city, state, postal_code, description, preferred_time)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id`,
    [
      r.firstName, r.lastName, r.businessName, r.email, r.phone,
      r.addressLine1, r.addressLine2, r.city, r.state, r.postalCode, r.description, r.preferredTime,
    ],
  );
  return rows[0]!.id;
}

/**
 * Copies the contact details from the customer's own record, and the address of the
 * place they picked. Undefined if they have no record, or no such place on the list.
 */
export async function insertFromCustomer(
  db: Queryable,
  companyId: string,
  userId: string,
  r: CreateWorkRequestInput,
): Promise<string | undefined> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO work_requests
       (company_id, customer_id, from_customer, first_name, last_name, business_name, email, phone,
        address_line1, address_line2, city, state, postal_code, description, preferred_time, place_id)
     SELECT c.company_id, c.id, true, c.first_name, c.last_name, c.business_name, c.email, c.phone,
            ${['address_line1', 'address_line2', 'city', 'state', 'postal_code']
              .map((column) => `CASE WHEN p.is_main THEN c.${column} ELSE p.${column} END`)
              .join(', ')}, $3, $4, $5::uuid
       FROM customers c JOIN customer_places p ON p.company_id = c.company_id AND p.customer_id = c.id
      WHERE c.company_id = $1 AND c.user_id = $2 AND p.is_active
        AND (p.id = $5::uuid OR ($5::uuid IS NULL AND p.is_main))
     RETURNING id`,
    [userId, r.description, r.preferredTime ?? null, r.placeId ?? null],
  );
  return rows[0]?.id;
}

/** How many came in over the last day, through the link or from one customer's login. */
export async function countToday(db: Queryable, companyId: string, userId?: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM work_requests r
      WHERE r.company_id = $1 AND r.created_at > now() - interval '1 day' AND ${
        userId
          ? `r.from_customer AND r.customer_id IN (SELECT id FROM customers WHERE company_id = $1 AND user_id = $2)`
          : 'NOT r.from_customer'
      }`,
    userId ? [userId] : [],
  );
  return rows[0]!.n;
}

export async function countNew(db: Queryable, companyId: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM work_requests WHERE company_id = $1 AND status = 'new'`,
  );
  return rows[0]!.n;
}

/** Notes that the company is about to be emailed. False when the daily limit is reached. */
export async function markNotified(db: Queryable, companyId: string, id: string, maxPerDay: number): Promise<boolean> {
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `UPDATE work_requests SET notified_at = now()
      WHERE company_id = $1 AND id = $2
        AND (SELECT count(*) FROM work_requests
              WHERE company_id = $1 AND notified_at > now() - interval '1 day') < $3`,
    [id, maxPerDay],
  );
  return rowCount === 1;
}

export async function setStatus(db: Queryable, companyId: string, id: string, status: WorkRequestStatus) {
  await tenantQuery(db, companyId, 'UPDATE work_requests SET status = $3 WHERE company_id = $1 AND id = $2', [id, status]);
}

export async function setCustomer(db: Queryable, companyId: string, id: string, customerId: string) {
  await tenantQuery(db, companyId, 'UPDATE work_requests SET customer_id = $3 WHERE company_id = $1 AND id = $2', [
    id,
    customerId,
  ]);
}

/** Records what a request became. A customer already set on it stays. */
export async function setOutcome(
  db: Queryable,
  companyId: string,
  id: string,
  made: { customerId: string; jobId?: string; quoteId?: string },
) {
  await tenantQuery(
    db,
    companyId,
    `UPDATE work_requests
        SET status = 'accepted', customer_id = COALESCE(customer_id, $3), job_id = $4, quote_id = $5
      WHERE company_id = $1 AND id = $2`,
    [id, made.customerId, made.jobId ?? null, made.quoteId ?? null],
  );
}

export async function remove(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const { rowCount } = await tenantQuery(db, companyId, 'DELETE FROM work_requests WHERE company_id = $1 AND id = $2', [id]);
  return rowCount === 1;
}

const digits = (phone: string | null) => (phone ?? '').replace(/\D/g, '').slice(-10);

/** Customers with the same email, or the same phone number however it is written. */
export async function findMatches(db: Queryable, companyId: string, r: Pick<WorkRequest, 'email' | 'phone'>) {
  const phone = digits(r.phone);
  const { rows } = await tenantQuery<{ id: string; name: string; email: string | null; phone: string | null }>(
    db,
    companyId,
    `SELECT id, name, email, phone FROM customers
      WHERE company_id = $1
        AND (lower(email) = $2 OR ($3 <> '' AND right(regexp_replace(phone, '\\D', '', 'g'), 10) = $3))
      ORDER BY created_at, id LIMIT 5`,
    // Too few digits would match strangers.
    [r.email?.toLowerCase() ?? null, phone.length >= 7 ? phone : ''],
  );
  return rows;
}
