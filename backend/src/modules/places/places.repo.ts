import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { placeAddressText, placeLabel } from '../../lib/addresses.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { CreatePlaceInput, ListPlacesInput, UpdatePlaceInput } from './places.schemas.ts';

export interface Place {
  id: string;
  customerId: string;
  /** The customer's own address, which is changed on the customer. */
  isMain: boolean;
  /** What it is called: its name, or else the start of its address. */
  label: string;
  name: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  /** All of it on one line. */
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
  entryNote: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const part = (column: string) => `CASE WHEN p.is_main THEN c.${column} ELSE p.${column} END`;

const SELECT = `
  SELECT p.id, p.customer_id AS "customerId", p.is_main AS "isMain", ${placeLabel('p')} AS label, p.name,
         ${part('address_line1')} AS "addressLine1", ${part('address_line2')} AS "addressLine2",
         ${part('city')} AS city, ${part('state')} AS state, ${part('postal_code')} AS "postalCode",
         ${placeAddressText('p', 'c')} AS address,
         p.contact_name AS "contactName", p.contact_phone AS "contactPhone", p.entry_note AS "entryNote",
         p.is_active AS "isActive", p.created_at AS "createdAt", p.updated_at AS "updatedAt"
  FROM customer_places p JOIN customers c ON c.company_id = p.company_id AND c.id = p.customer_id`;

const COLUMNS: Record<string, string> = {
  name: 'name',
  addressLine1: 'address_line1',
  addressLine2: 'address_line2',
  city: 'city',
  state: 'state',
  postalCode: 'postal_code',
  contactName: 'contact_name',
  contactPhone: 'contact_phone',
  entryNote: 'entry_note',
  isActive: 'is_active',
};

/** The places of one customer, or those still on the list of the customer with this login. */
export type Whose = { customerId: string } | { userId: string };

export async function list(db: Queryable, companyId: string, whose: Whose, q: ListPlacesInput) {
  const [where, value] =
    'customerId' in whose ? ['p.customer_id = $2', whose.customerId] : ['c.user_id = $2 AND p.is_active', whose.userId];
  const count = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS n FROM customer_places p JOIN customers c ON c.company_id = p.company_id AND c.id = p.customer_id
      WHERE p.company_id = $1 AND ${where}`,
    [value],
  );
  const { rows } = await tenantQuery<Place>(
    db,
    companyId,
    `${SELECT} WHERE p.company_id = $1 AND ${where}
     ORDER BY p.is_active DESC, p.is_main DESC, lower(${placeLabel('p')}), p.id LIMIT $3 OFFSET $4`,
    [value, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: count.rows[0]!.n };
}

export async function findById(db: Queryable, companyId: string, customerId: string, id: string, { forUpdate = false } = {}) {
  const { rows } = await tenantQuery<Place>(
    db,
    companyId,
    `${SELECT} WHERE p.company_id = $1 AND p.customer_id = $2 AND p.id = $3 ${forUpdate ? 'FOR UPDATE OF p' : ''}`,
    [customerId, id],
  );
  return rows[0];
}

export async function findMain(db: Queryable, companyId: string, customerId: string): Promise<Place | undefined> {
  const { rows } = await tenantQuery<Place>(
    db,
    companyId,
    `${SELECT} WHERE p.company_id = $1 AND p.customer_id = $2 AND p.is_main`,
    [customerId],
  );
  return rows[0];
}

export async function countOf(db: Queryable, companyId: string, customerId: string): Promise<number> {
  const sql = 'SELECT count(*)::int AS n FROM customer_places WHERE company_id = $1 AND customer_id = $2';
  return (await tenantQuery<{ n: number }>(db, companyId, sql, [customerId])).rows[0]!.n;
}

export async function insert(db: Queryable, companyId: string, customerId: string, p: CreatePlaceInput): Promise<string> {
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO customer_places
       (company_id, customer_id, name, address_line1, address_line2, city, state, postal_code, contact_name, contact_phone, entry_note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      customerId, p.name ?? null, p.addressLine1, p.addressLine2 ?? null, p.city ?? null, p.state ?? null,
      p.postalCode ?? null, p.contactName ?? null, p.contactPhone ?? null, p.entryNote ?? null,
    ],
  );
  return rows[0]!.id;
}

export async function update(db: Queryable, companyId: string, id: string, input: UpdatePlaceInput): Promise<void> {
  const { clause, values } = buildSet(COLUMNS, input, 3);
  await tenantQuery(db, companyId, `UPDATE customer_places SET ${clause} WHERE company_id = $1 AND id = $2`, [id, ...values]);
}

/** Moves the unfinished jobs at a place that had its old address to the new one, and returns their ids. */
export async function moveJobs(
  db: Queryable,
  companyId: string,
  placeId: string,
  from: string | null,
  to: string,
): Promise<{ id: string; before: string | null }[]> {
  const { rows } = await tenantQuery<{ id: string; before: string | null }>(
    db,
    companyId,
    `UPDATE jobs j SET service_address = $4
       FROM (SELECT id, service_address AS before FROM jobs
              WHERE company_id = $1 AND place_id = $2 AND status NOT IN ('completed', 'cancelled')
                AND lower(btrim(service_address)) IS NOT DISTINCT FROM lower($3::text)
              ORDER BY id FOR UPDATE) old
      WHERE j.company_id = $1 AND j.id = old.id
      RETURNING j.id, old.before`,
    [placeId, from, to],
  );
  return rows;
}
