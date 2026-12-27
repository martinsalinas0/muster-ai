import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { addressText } from '../../lib/addresses.ts';
import { NAME_COLUMNS, UPDATABLE_NAMES, nameSearch, toName, type NameParts, type NameRow } from '../../lib/names.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { UpdateCustomerInput } from './customers.schemas.ts';

interface CustomerRow extends NameRow {
  id: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Customer extends NameParts {
  id: string;
  userId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const COLUMNS = `id, user_id, ${NAME_COLUMNS}, email, phone, address_line1, address_line2, city, state, postal_code, notes,
  created_at, updated_at`;

const UPDATABLE: Record<string, string> = {
  ...UPDATABLE_NAMES,
  email: 'email',
  phone: 'phone',
  addressLine1: 'address_line1',
  addressLine2: 'address_line2',
  city: 'city',
  state: 'state',
  postalCode: 'postal_code',
  notes: 'notes',
};

const toCustomer = (r: CustomerRow): Customer => ({
  id: r.id,
  userId: r.user_id,
  ...toName(r),
  email: r.email,
  phone: r.phone,
  addressLine1: r.address_line1,
  addressLine2: r.address_line2,
  city: r.city,
  state: r.state,
  postalCode: r.postal_code,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Restricts a query to the caller's own customer record ("own" scope). */
export type Visibility = { onlyUserId?: string };

export async function list(
  db: Queryable,
  companyId: string,
  q: { page: number; pageSize: number; search?: string | undefined },
  vis: Visibility,
  searchIn: { phone: boolean; email: boolean; address: boolean },
): Promise<{ items: Customer[]; total: number }> {
  const where = ['company_id = $1'];
  const params: unknown[] = [];
  if (vis.onlyUserId) {
    params.push(vis.onlyUserId);
    where.push(`user_id = $${params.length + 1}`);
  }
  if (q.search) {
    params.push(likePattern(q.search));
    const p = `$${params.length + 1}`;
    // Only what the caller may see, or searching would reveal the rest.
    const columns = [nameSearch(), ...(searchIn.email ? ['email'] : []), ...(searchIn.phone ? ['phone'] : [])];
    const matches = columns.map((column) => `${column} ILIKE ${p}`);
    if (searchIn.address) {
      matches.push(
        `${addressText('customers')} ILIKE ${p}`,
        `id IN (SELECT p.customer_id FROM customer_places p
                 WHERE p.company_id = $1 AND (p.name ILIKE ${p} OR ${addressText('p')} ILIKE ${p}))`,
      );
    }
    where.push(`(${matches.join(' OR ')})`);
  }
  const whereSql = where.join(' AND ');

  const total = (
    await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n FROM customers WHERE ${whereSql}`, params)
  ).rows[0]!.n;

  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<CustomerRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM customers WHERE ${whereSql}
     ORDER BY created_at DESC, id DESC LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toCustomer), total };
}

export async function findById(db: Queryable, companyId: string, id: string, vis: Visibility = {}) {
  const params: unknown[] = [id];
  let extra = '';
  if (vis.onlyUserId) {
    params.push(vis.onlyUserId);
    extra = ' AND user_id = $3';
  }
  const { rows } = await tenantQuery<CustomerRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM customers WHERE company_id = $1 AND id = $2${extra}`,
    params,
  );
  return rows[0] ? toCustomer(rows[0]) : undefined;
}

export async function insert(
  db: Queryable,
  companyId: string,
  c: Omit<Customer, 'id' | 'name' | 'createdAt' | 'updatedAt'>,
): Promise<Customer> {
  const { rows } = await tenantQuery<CustomerRow>(
    db,
    companyId,
    `INSERT INTO customers
       (company_id, user_id, first_name, last_name, business_name, email, phone,
        address_line1, address_line2, city, state, postal_code, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING ${COLUMNS}`,
    [
      c.userId, c.firstName, c.lastName, c.businessName, c.email, c.phone,
      c.addressLine1, c.addressLine2, c.city, c.state, c.postalCode, c.notes,
    ],
  );
  return toCustomer(rows[0]!);
}

export async function update(db: Queryable, companyId: string, id: string, input: UpdateCustomerInput) {
  const { clause, values } = buildSet(UPDATABLE, input, 3);
  const { rows } = await tenantQuery<CustomerRow>(
    db,
    companyId,
    `UPDATE customers SET ${clause} WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, ...values],
  );
  return rows[0] ? toCustomer(rows[0]) : undefined;
}

export async function hasJobs(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const { rows } = await tenantQuery(
    db,
    companyId,
    'SELECT 1 FROM jobs WHERE company_id = $1 AND customer_id = $2 LIMIT 1',
    [id],
  );
  return rows.length > 0;
}

/** Deletes the customer and returns its linked user id, if any. */
export async function remove(db: Queryable, companyId: string, id: string) {
  const { rows } = await tenantQuery<{ user_id: string | null }>(
    db,
    companyId,
    'DELETE FROM customers WHERE company_id = $1 AND id = $2 RETURNING user_id',
    [id],
  );
  return rows[0];
}
