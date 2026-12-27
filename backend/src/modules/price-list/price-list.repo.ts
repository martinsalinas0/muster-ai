import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { CreateItemInput, ListItemsInput, PriceKind, UpdateItemInput } from './price-list.schemas.ts';

interface ItemRow {
  id: string;
  kind: PriceKind;
  name: string;
  unit_price_cents: number;
  taxable: boolean;
  is_active: boolean;
}

export interface PriceListItem {
  id: string;
  kind: PriceKind;
  name: string;
  unitPriceCents: number;
  taxable: boolean;
  isActive: boolean;
}

/** Unique index behind the rule that a service or part is listed once. */
export const NAME_CONSTRAINT = 'price_list_items_company_kind_name_key';

const COLUMNS = 'id, kind, name, unit_price_cents, taxable, is_active';

const UPDATABLE: Record<string, string> = {
  name: 'name',
  unitPriceCents: 'unit_price_cents',
  taxable: 'taxable',
  isActive: 'is_active',
};

const toItem = (r: ItemRow): PriceListItem => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  unitPriceCents: r.unit_price_cents,
  taxable: r.taxable,
  isActive: r.is_active,
});

export async function list(db: Queryable, companyId: string, q: ListItemsInput) {
  const where = ['company_id = $1'];
  const params: unknown[] = [];
  const add = (value: unknown, sql: (param: string) => string) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  if (q.kind) add(q.kind, (p) => `kind = ${p}`);
  if (q.isActive !== undefined) add(q.isActive, (p) => `is_active = ${p}`);
  if (q.search) add(likePattern(q.search), (p) => `name ILIKE ${p}`);
  const whereSql = where.join(' AND ');
  const total = (
    await tenantQuery<{ n: number }>(
      db,
      companyId,
      `SELECT count(*)::int AS n FROM price_list_items WHERE ${whereSql}`,
      params,
    )
  ).rows[0]!.n;
  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<ItemRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM price_list_items WHERE ${whereSql}
     ORDER BY lower(name), id LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toItem), total };
}

export async function insert(db: Queryable, companyId: string, i: CreateItemInput): Promise<PriceListItem> {
  const { rows } = await tenantQuery<ItemRow>(
    db,
    companyId,
    `INSERT INTO price_list_items (company_id, kind, name, unit_price_cents, taxable)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
    [i.kind, i.name, i.unitPriceCents, i.taxable],
  );
  return toItem(rows[0]!);
}

export async function update(db: Queryable, companyId: string, id: string, input: UpdateItemInput) {
  const { clause, values } = buildSet(UPDATABLE, input, 3);
  const { rows } = await tenantQuery<ItemRow>(
    db,
    companyId,
    `UPDATE price_list_items SET ${clause} WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, ...values],
  );
  return rows[0] ? toItem(rows[0]) : undefined;
}
