import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { addressText, placeAddressText, placeLabel } from '../../lib/addresses.ts';
import { nameSearch } from '../../lib/names.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { InvoiceItem } from '../invoices/invoices.repo.ts';
import type { Totals } from '../invoices/invoices.totals.ts';
import type { ListQuotesInput, QuoteStatus } from './quotes.schemas.ts';

const FIRST_NUMBER = 1001;

export interface Quote extends Totals {
  id: string;
  number: number;
  title: string;
  status: QuoteStatus;
  /** Goes up with every edit. */
  revision: number;
  customerId: string;
  customerName: string;
  customerAddress: string | null;
  customerEmail: string | null;
  placeId: string | null;
  placeLabel: string | null;
  /** Where the work is, when that is not the customer's own address. */
  workAddress: string | null;
  /** The job made when it was accepted. */
  jobId: string | null;
  jobTitle: string | null;
  /** Dates without a time, such as 2027-01-31. */
  issuedOn: string;
  expiresOn: string;
  message: string | null;
  taxMillipercent: number;
  /** Set when the discount is a percentage. */
  discountMillipercent: number | null;
  depositCents: number | null;
  sentAt: Date | null;
  answeredAt: Date | null;
  answeredBy: 'customer' | 'company' | null;
  emailedAt: Date | null;
  emailedTo: string | null;
  remindedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Dates are read as text: pg would turn them into midnight in the server's zone.
const COLUMNS = `q.id, q.number, q.title, q.status, q.revision, q.customer_id AS "customerId", cu.name AS "customerName",
  ${addressText('cu')} AS "customerAddress", cu.email AS "customerEmail", q.place_id AS "placeId",
  CASE WHEN p.id IS NOT NULL THEN ${placeLabel('p')} END AS "placeLabel",
  CASE WHEN NOT p.is_main THEN ${placeAddressText('p', 'cu')} END AS "workAddress", j.id AS "jobId", j.title AS "jobTitle",
  q.issued_on::text AS "issuedOn", q.expires_on::text AS "expiresOn", q.message,
  q.tax_millipercent AS "taxMillipercent", q.subtotal_cents AS "subtotalCents",
  q.discount_millipercent AS "discountMillipercent", q.discount_cents AS "discountCents", q.tax_cents AS "taxCents",
  q.total_cents AS "totalCents", q.deposit_cents AS "depositCents", q.sent_at AS "sentAt",
  q.answered_at AS "answeredAt", q.answered_by AS "answeredBy", q.emailed_at AS "emailedAt",
  q.emailed_to AS "emailedTo", q.reminded_at AS "remindedAt", q.created_at AS "createdAt", q.updated_at AS "updatedAt"`;

// If the job was moved to another customer, its title must not show on this one's quote.
const FROM = `FROM quotes q
  JOIN customers cu ON cu.company_id = q.company_id AND cu.id = q.customer_id
  LEFT JOIN customer_places p ON p.company_id = q.company_id AND p.id = q.place_id
  LEFT JOIN jobs j ON j.company_id = q.company_id AND j.id = q.job_id AND j.customer_id = q.customer_id`;

/** Restricts a query to the caller's own quotes, once they have been sent. */
export type Visibility = { ownUserId?: string };

const ownFilter = (param: string) => `(cu.user_id = ${param} AND q.status <> 'draft')`;

export async function list(
  db: Queryable,
  companyId: string,
  q: ListQuotesInput,
  vis: Visibility,
): Promise<{ items: Quote[]; total: number }> {
  const where = ['q.company_id = $1'];
  const params: unknown[] = [];
  const add = (value: unknown, sql: (param: string) => string) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  if (vis.ownUserId) add(vis.ownUserId, ownFilter);
  if (q.status === 'expired') {
    add(q.timeZone, (p) => `q.status = 'sent' AND q.expires_on < (now() AT TIME ZONE ${p}::text)::date`);
  } else if (q.status) add(q.status, (p) => `q.status = ${p}`);
  if (q.customerId) add(q.customerId, (p) => `q.customer_id = ${p}`);
  // Through the join, so a job that moved to another customer does not lead to this one's quote.
  if (q.jobId) add(q.jobId, (p) => `j.id = ${p}`);
  if (q.search) {
    add(likePattern(q.search.replace(/^#/, '')), (p) => `(q.number::text LIKE ${p} OR q.title ILIKE ${p} OR ${nameSearch('cu.')} ILIKE ${p})`);
  }
  const tail = `${FROM} WHERE ${where.join(' AND ')}`;

  const total = (await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n ${tail}`, params)).rows[0]!.n;
  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<Quote>(
    db,
    companyId,
    `SELECT ${COLUMNS} ${tail} ORDER BY q.number DESC LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total };
}

export async function findById(
  db: Queryable,
  companyId: string,
  id: string,
  vis: Visibility = {},
  options: { forUpdate?: boolean } = {},
): Promise<Quote | undefined> {
  const params: unknown[] = [id];
  if (vis.ownUserId) params.push(vis.ownUserId);
  const { rows } = await tenantQuery<Quote>(
    db,
    companyId,
    `SELECT ${COLUMNS} ${FROM} WHERE q.company_id = $1 AND q.id = $2${vis.ownUserId ? ` AND ${ownFilter('$3')}` : ''}${
      options.forUpdate ? ' FOR UPDATE OF q' : ''
    }`,
    params,
  );
  return rows[0];
}

export async function listItems(db: Queryable, companyId: string, quoteId: string): Promise<InvoiceItem[]> {
  const { rows } = await tenantQuery<InvoiceItem>(
    db,
    companyId,
    `SELECT description, quantity::float8 AS quantity, unit_price_cents AS "unitPriceCents", taxable,
            amount_cents AS "amountCents"
     FROM quote_items WHERE company_id = $1 AND quote_id = $2 ORDER BY position`,
    [quoteId],
  );
  return rows;
}

/** Gives out the next quote number. Holds a lock until the transaction ends, so none is used twice. */
async function nextNumber(db: Queryable, companyId: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `INSERT INTO quote_counters (company_id, last_number) VALUES ($1, $2)
     ON CONFLICT (company_id) DO UPDATE SET last_number = quote_counters.last_number + 1
     RETURNING last_number AS n`,
    [FIRST_NUMBER],
  );
  return rows[0]!.n;
}

export interface QuoteFields extends Totals {
  customerId: string;
  placeId: string | null;
  title: string;
  issuedOn: string;
  expiresOn: string;
  message: string | null;
  taxMillipercent: number;
  /** Set when the discount is a percentage. */
  discountMillipercent: number | null;
  depositCents: number | null;
}

const FIELD_COLUMNS: Record<keyof QuoteFields, string> = {
  customerId: 'customer_id',
  placeId: 'place_id',
  title: 'title',
  issuedOn: 'issued_on',
  expiresOn: 'expires_on',
  message: 'message',
  taxMillipercent: 'tax_millipercent',
  depositCents: 'deposit_cents',
  subtotalCents: 'subtotal_cents',
  discountMillipercent: 'discount_millipercent',
  discountCents: 'discount_cents',
  taxCents: 'tax_cents',
  totalCents: 'total_cents',
};

/** Creates a draft without its items and returns its id. Run inside a transaction. */
export async function insert(db: Queryable, companyId: string, f: QuoteFields): Promise<string> {
  const fields = Object.keys(FIELD_COLUMNS) as (keyof QuoteFields)[];
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO quotes (company_id, number, ${fields.map((k) => FIELD_COLUMNS[k]).join(', ')})
     VALUES ($1, $2, ${fields.map((_, n) => `$${n + 3}`).join(', ')}) RETURNING id`,
    [await nextNumber(db, companyId), ...fields.map((k) => f[k])],
  );
  return rows[0]!.id;
}

/** Saves a new version. A declined quote becomes a draft again, and its link stops working. */
export async function update(db: Queryable, companyId: string, id: string, changes: Partial<QuoteFields>) {
  const { clause, values } = buildSet(FIELD_COLUMNS, changes, 3);
  await tenantQuery(
    db,
    companyId,
    `UPDATE quotes SET ${clause}, revision = revision + 1, answered_at = NULL, answered_by = NULL,
       status = CASE WHEN status = 'declined' THEN 'draft' ELSE status END,
       link_token_hash = CASE WHEN status <> 'declined' THEN link_token_hash END
     WHERE company_id = $1 AND id = $2 AND status <> 'accepted'`,
    [id, ...values],
  );
}

export async function replaceItems(db: Queryable, companyId: string, quoteId: string, items: readonly InvoiceItem[]) {
  await tenantQuery(db, companyId, 'DELETE FROM quote_items WHERE company_id = $1 AND quote_id = $2', [quoteId]);
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO quote_items (company_id, quote_id, position, description, quantity, unit_price_cents, amount_cents, taxable)
     SELECT $1, $2, position, description, quantity, price, amount, taxable
     FROM unnest($3::text[], $4::numeric[], $5::int[], $6::int[], $7::boolean[])
       WITH ORDINALITY AS t(description, quantity, price, amount, taxable, position)`,
    [
      quoteId,
      items.map((i) => i.description),
      items.map((i) => i.quantity),
      items.map((i) => i.unitPriceCents),
      items.map((i) => i.amountCents),
      items.map((i) => i.taxable),
    ],
  );
}

export async function markSent(db: Queryable, companyId: string, id: string) {
  await tenantQuery(
    db,
    companyId,
    `UPDATE quotes SET status = 'sent', sent_at = now() WHERE company_id = $1 AND id = $2 AND status = 'draft'`,
    [id],
  );
}

export async function setAnswer(
  db: Queryable,
  companyId: string,
  id: string,
  answer: { status: 'accepted' | 'declined'; by: 'customer' | 'company'; jobId: string | null },
) {
  await tenantQuery(
    db,
    companyId,
    `UPDATE quotes SET status = $3, answered_by = $4, job_id = $5, answered_at = now()
     WHERE company_id = $1 AND id = $2`,
    [id, answer.status, answer.by, answer.jobId],
  );
}

/** Makes this the quote's only private link and returns the hash it replaces. The quote must be locked. */
export async function setLink(db: Queryable, companyId: string, id: string, tokenHash: string): Promise<string | null> {
  const { rows } = await tenantQuery<{ link_token_hash: string | null }>(
    db,
    companyId,
    'SELECT link_token_hash FROM quotes WHERE company_id = $1 AND id = $2',
    [id],
  );
  await tenantQuery(db, companyId, 'UPDATE quotes SET link_token_hash = $3 WHERE company_id = $1 AND id = $2', [
    id,
    tokenHash,
  ]);
  return rows[0]?.link_token_hash ?? null;
}

/** Puts the previous link back after a failed email, unless yet another replaced it. */
export async function restoreLink(db: Queryable, companyId: string, id: string, failed: string, previous: string | null) {
  await tenantQuery(
    db,
    companyId,
    'UPDATE quotes SET link_token_hash = $4 WHERE company_id = $1 AND id = $2 AND link_token_hash = $3',
    [id, failed, previous],
  );
}

export async function markEmailed(db: Queryable, companyId: string, id: string, to: string, isReminder: boolean) {
  await tenantQuery(
    db,
    companyId,
    `UPDATE quotes SET emailed_at = now(), emailed_to = $3, reminded_at = CASE WHEN $4 THEN now() ELSE reminded_at END
     WHERE company_id = $1 AND id = $2`,
    [id, to, isReminder],
  );
}

/** Whether the customer can still answer it, by the date in that time zone. */
export async function isWaiting(db: Queryable, companyId: string, id: string, timeZone: string): Promise<boolean> {
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `SELECT 1 FROM quotes WHERE company_id = $1 AND id = $2 AND status = 'sent' AND expires_on >= (now() AT TIME ZONE $3::text)::date`,
    [id, timeZone],
  );
  return rowCount === 1;
}

export async function remove(db: Queryable, companyId: string, id: string) {
  await tenantQuery(db, companyId, 'DELETE FROM quotes WHERE company_id = $1 AND id = $2', [id]);
}

export async function customerHasQuotes(db: Queryable, companyId: string, customerId: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    'SELECT 1 FROM quotes WHERE company_id = $1 AND customer_id = $2 LIMIT 1',
    [customerId],
  );
  return result.rows.length > 0;
}
