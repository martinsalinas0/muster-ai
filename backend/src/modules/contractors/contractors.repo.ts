import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { NAME_COLUMNS, UPDATABLE_NAMES, nameSearch, toName, type NameParts, type NameRow } from '../../lib/names.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { ListContractorsInput, UpdateContractorInput } from './contractors.schemas.ts';

/** When a license or insurance runs out. */
export interface Expiry {
  kind: 'license' | 'insurance';
  expiresOn: string;
}

interface ContractorRow extends NameRow {
  id: string;
  user_id: string | null;
  email: string;
  phone: string | null;
  trade: string | null;
  is_active: boolean;
  notes: string | null;
  expiries: Expiry[];
  created_at: Date;
  updated_at: Date;
}

export interface Contractor extends NameParts {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string | null;
  trade: string | null;
  isActive: boolean;
  notes: string | null;
  /** The soonest first. */
  expiries: Expiry[];
  createdAt: Date;
  updatedAt: Date;
}

/** Unique index behind the one-email-per-company rule. */
export const EMAIL_CONSTRAINT = 'contractors_company_email_lower_key';

const COLUMNS = `id, user_id, ${NAME_COLUMNS}, email, phone, trade, is_active, notes, created_at, updated_at,
  (SELECT COALESCE(json_agg(json_build_object('kind', p.kind, 'expiresOn', p.expires_on) ORDER BY p.expires_on), '[]')
     FROM contractor_papers p
    WHERE p.company_id = contractors.company_id AND p.contractor_id = contractors.id
      AND p.expires_on IS NOT NULL) AS expiries`;

const UPDATABLE: Record<string, string> = {
  ...UPDATABLE_NAMES,
  email: 'email',
  phone: 'phone',
  trade: 'trade',
  isActive: 'is_active',
  notes: 'notes',
};

const toContractor = (r: ContractorRow): Contractor => ({
  id: r.id,
  userId: r.user_id,
  ...toName(r),
  email: r.email,
  phone: r.phone,
  trade: r.trade,
  isActive: r.is_active,
  notes: r.notes,
  expiries: r.expiries,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Restricts a query to the caller's own contractor record ("own" scope). */
export type Visibility = { onlyUserId?: string };

export async function list(
  db: Queryable,
  companyId: string,
  q: ListContractorsInput,
  vis: Visibility,
): Promise<{ items: Contractor[]; total: number }> {
  const where = ['company_id = $1'];
  const params: unknown[] = [];
  if (vis.onlyUserId) {
    params.push(vis.onlyUserId);
    where.push(`user_id = $${params.length + 1}`);
  }
  if (q.isActive !== undefined) {
    params.push(q.isActive);
    where.push(`is_active = $${params.length + 1}`);
  }
  if (q.search) {
    params.push(likePattern(q.search));
    const p = `$${params.length + 1}`;
    where.push(`(${nameSearch()} ILIKE ${p} OR email ILIKE ${p} OR phone ILIKE ${p} OR trade ILIKE ${p})`);
  }
  const whereSql = where.join(' AND ');

  const total = (
    await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n FROM contractors WHERE ${whereSql}`, params)
  ).rows[0]!.n;

  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<ContractorRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM contractors WHERE ${whereSql}
     ORDER BY created_at DESC, id DESC LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toContractor), total };
}

export async function findById(db: Queryable, companyId: string, id: string, vis: Visibility = {}) {
  const params: unknown[] = [id];
  let extra = '';
  if (vis.onlyUserId) {
    params.push(vis.onlyUserId);
    extra = ' AND user_id = $3';
  }
  const { rows } = await tenantQuery<ContractorRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM contractors WHERE company_id = $1 AND id = $2${extra}`,
    params,
  );
  return rows[0] ? toContractor(rows[0]) : undefined;
}

export async function insert(
  db: Queryable,
  companyId: string,
  c: Omit<Contractor, 'id' | 'name' | 'isActive' | 'expiries' | 'createdAt' | 'updatedAt'>,
): Promise<Contractor> {
  const { rows } = await tenantQuery<ContractorRow>(
    db,
    companyId,
    `INSERT INTO contractors (company_id, user_id, first_name, last_name, business_name, email, phone, trade, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
    [c.userId, c.firstName, c.lastName, c.businessName, c.email, c.phone, c.trade, c.notes],
  );
  return toContractor(rows[0]!);
}

export async function update(db: Queryable, companyId: string, id: string, input: UpdateContractorInput) {
  const { clause, values } = buildSet(UPDATABLE, input, 3);
  const { rows } = await tenantQuery<ContractorRow>(
    db,
    companyId,
    `UPDATE contractors SET ${clause} WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, ...values],
  );
  return rows[0] ? toContractor(rows[0]) : undefined;
}

/** Deletes the contractor and returns its linked user id, if any. */
export async function remove(db: Queryable, companyId: string, id: string) {
  const { rows } = await tenantQuery<{ user_id: string | null }>(
    db,
    companyId,
    'DELETE FROM contractors WHERE company_id = $1 AND id = $2 RETURNING user_id',
    [id],
  );
  return rows[0];
}
