import type { Queryable } from '../../db/pool.ts';
import { addressText } from '../../lib/addresses.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { nameSearch } from '../../lib/names.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { InvoiceStatus, ListInvoicesInput, PaymentInput, PaymentMethod } from './invoices.schemas.ts';
import type { Totals } from './invoices.totals.ts';

const FIRST_NUMBER = 1001;

export interface InvoiceItem {
  description: string;
  quantity: number;
  unitPriceCents: number;
  taxable: boolean;
  amountCents: number;
}

export interface Payment {
  id: string;
  amountCents: number;
  receivedOn: string;
  /** Null if it was recorded before methods existed. */
  method: PaymentMethod | null;
  reference: string | null;
}

export interface Invoice extends Totals {
  id: string;
  number: number;
  status: InvoiceStatus;
  customerId: string;
  customerName: string;
  customerAddress: string | null;
  customerEmail: string | null;
  /** Where its job was, when that is not the customer's own address. */
  workAddress: string | null;
  jobId: string | null;
  jobTitle: string | null;
  /** Dates without a time, such as 2027-01-31. */
  issuedOn: string;
  dueOn: string;
  message: string | null;
  taxMillipercent: number;
  /** Set when the discount is a percentage. */
  discountMillipercent: number | null;
  /** The sum of its payments. */
  paidCents: number;
  depositCents: number | null;
  sentAt: Date | null;
  paidAt: Date | null;
  voidedAt: Date | null;
  emailedAt: Date | null;
  emailedTo: string | null;
  remindedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Dates are read as text: pg would turn them into midnight in the server's zone.
const COLUMNS = `i.id, i.number, i.status, i.customer_id AS "customerId", cu.name AS "customerName",
  ${addressText('cu')} AS "customerAddress", cu.email AS "customerEmail",
  CASE WHEN lower(btrim(j.service_address)) IS DISTINCT FROM lower(${addressText('cu')}) THEN j.service_address END AS "workAddress",
  j.id AS "jobId", j.title AS "jobTitle", i.issued_on::text AS "issuedOn", i.due_on::text AS "dueOn",
  i.message, i.tax_millipercent AS "taxMillipercent", i.subtotal_cents AS "subtotalCents",
  i.discount_millipercent AS "discountMillipercent", i.discount_cents AS "discountCents",
  i.tax_cents AS "taxCents", i.total_cents AS "totalCents", i.paid_cents AS "paidCents", i.deposit_cents AS "depositCents", i.sent_at AS "sentAt", i.paid_at AS "paidAt",
  i.voided_at AS "voidedAt", i.emailed_at AS "emailedAt", i.emailed_to AS "emailedTo", i.reminded_at AS "remindedAt", i.created_at AS "createdAt", i.updated_at AS "updatedAt"`;

// If a job was moved to another customer, its title must not show on this one's invoice.
const FROM = `FROM invoices i
  JOIN customers cu ON cu.company_id = i.company_id AND cu.id = i.customer_id
  LEFT JOIN jobs j ON j.company_id = i.company_id AND j.id = i.job_id AND j.customer_id = i.customer_id`;

/** Restricts a query to the caller's own invoices, once they have been sent. */
export type Visibility = { ownUserId?: string };

const ownFilter = (param: string) => `(cu.user_id = ${param} AND i.status <> 'draft')`;

export async function list(
  db: Queryable,
  companyId: string,
  q: ListInvoicesInput,
  vis: Visibility,
): Promise<{ items: Invoice[]; total: number }> {
  const where = ['i.company_id = $1'];
  const params: unknown[] = [];
  const add = (value: unknown, sql: (param: string) => string) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  if (vis.ownUserId) add(vis.ownUserId, ownFilter);
  if (q.status === 'overdue') {
    add(q.timeZone, (p) => `i.status = 'sent' AND i.due_on < (now() AT TIME ZONE ${p}::text)::date`);
  } else if (q.status === 'paid_this_month') {
    add(q.timeZone, (p) => {
      const month = `date_trunc('month', now() AT TIME ZONE ${p}::text)`;
      return `i.id IN (SELECT invoice_id FROM invoice_payments
        WHERE company_id = $1 AND received_on >= ${month} AND received_on < ${month} + interval '1 month')`;
    });
  } else if (q.status) add(q.status, (p) => `i.status = ${p}`);
  if (q.customerId) add(q.customerId, (p) => `i.customer_id = ${p}`);
  if (q.jobId) add(q.jobId, (p) => `i.job_id = ${p}`);
  if (q.search) add(likePattern(q.search.replace(/^#/, '')), (p) => `(i.number::text LIKE ${p} OR ${nameSearch('cu.')} ILIKE ${p})`);
  const tail = `${FROM} WHERE ${where.join(' AND ')}`;

  const total = (await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n ${tail}`, params)).rows[0]!.n;
  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<Invoice>(
    db,
    companyId,
    `SELECT ${COLUMNS} ${tail} ORDER BY i.number DESC LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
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
): Promise<Invoice | undefined> {
  const params: unknown[] = [id];
  if (vis.ownUserId) params.push(vis.ownUserId);
  const { rows } = await tenantQuery<Invoice>(
    db,
    companyId,
    `SELECT ${COLUMNS} ${FROM} WHERE i.company_id = $1 AND i.id = $2${vis.ownUserId ? ` AND ${ownFilter('$3')}` : ''}${
      options.forUpdate ? ' FOR UPDATE OF i' : ''
    }`,
    params,
  );
  return rows[0];
}

export async function listItems(db: Queryable, companyId: string, invoiceId: string): Promise<InvoiceItem[]> {
  const { rows } = await tenantQuery<InvoiceItem>(
    db,
    companyId,
    `SELECT description, quantity::float8 AS quantity, unit_price_cents AS "unitPriceCents", taxable,
            amount_cents AS "amountCents"
     FROM invoice_items WHERE company_id = $1 AND invoice_id = $2 ORDER BY position`,
    [invoiceId],
  );
  return rows;
}

/** Gives out the next invoice number. Holds a lock until the transaction ends, so none is used twice. */
async function nextNumber(db: Queryable, companyId: string): Promise<number> {
  const { rows } = await tenantQuery<{ n: number }>(
    db,
    companyId,
    `INSERT INTO invoice_counters (company_id, last_number) VALUES ($1, $2)
     ON CONFLICT (company_id) DO UPDATE SET last_number = invoice_counters.last_number + 1
     RETURNING last_number AS n`,
    [FIRST_NUMBER],
  );
  return rows[0]!.n;
}

export interface InvoiceFields extends Totals {
  customerId: string;
  jobId: string | null;
  issuedOn: string;
  dueOn: string;
  message: string | null;
  taxMillipercent: number;
  /** Set when the discount is a percentage. */
  discountMillipercent: number | null;
  depositCents: number | null;
}

const FIELD_COLUMNS: Record<keyof InvoiceFields, string> = {
  customerId: 'customer_id',
  jobId: 'job_id',
  issuedOn: 'issued_on',
  dueOn: 'due_on',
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
export async function insert(db: Queryable, companyId: string, f: InvoiceFields): Promise<string> {
  const fields = Object.keys(FIELD_COLUMNS) as (keyof InvoiceFields)[];
  const { rows } = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO invoices (company_id, number, ${fields.map((k) => FIELD_COLUMNS[k]).join(', ')})
     VALUES ($1, $2, ${fields.map((_, n) => `$${n + 3}`).join(', ')}) RETURNING id`,
    [await nextNumber(db, companyId), ...fields.map((k) => f[k])],
  );
  return rows[0]!.id;
}

export async function update(db: Queryable, companyId: string, id: string, changes: Partial<InvoiceFields>) {
  const { clause, values } = buildSet(FIELD_COLUMNS, changes, 3);
  if (!clause) return;
  await tenantQuery(db, companyId, `UPDATE invoices SET ${clause} WHERE company_id = $1 AND id = $2`, [id, ...values]);
}

export async function replaceItems(db: Queryable, companyId: string, invoiceId: string, items: readonly InvoiceItem[]) {
  await tenantQuery(db, companyId, 'DELETE FROM invoice_items WHERE company_id = $1 AND invoice_id = $2', [invoiceId]);
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO invoice_items (company_id, invoice_id, position, description, quantity, unit_price_cents, amount_cents, taxable)
     SELECT $1, $2, position, description, quantity, price, amount, taxable
     FROM unnest($3::text[], $4::numeric[], $5::int[], $6::int[], $7::boolean[])
       WITH ORDINALITY AS t(description, quantity, price, amount, taxable, position)`,
    [
      invoiceId,
      items.map((i) => i.description),
      items.map((i) => i.quantity),
      items.map((i) => i.unitPriceCents),
      items.map((i) => i.amountCents),
      items.map((i) => i.taxable),
    ],
  );
}

/** Sends or voids an invoice. Whether it is paid follows from its payments: see settle. */
export async function setStatus(db: Queryable, companyId: string, id: string, status: 'sent' | 'void') {
  await tenantQuery(
    db,
    companyId,
    `UPDATE invoices SET status = $3::text,
       sent_at = COALESCE(sent_at, now()),
       voided_at = CASE WHEN $3::text = 'void' THEN now() END,
       link_token_hash = CASE WHEN $3::text <> 'void' THEN link_token_hash END
     WHERE company_id = $1 AND id = $2`,
    [id, status],
  );
}

export async function listPayments(db: Queryable, companyId: string, invoiceId: string): Promise<Payment[]> {
  const { rows } = await tenantQuery<Payment>(
    db,
    companyId,
    `SELECT id, amount_cents AS "amountCents", received_on::text AS "receivedOn", method, reference
     FROM invoice_payments WHERE company_id = $1 AND invoice_id = $2 ORDER BY received_on, created_at, id`,
    [invoiceId],
  );
  return rows;
}

export async function insertPayment(db: Queryable, companyId: string, invoiceId: string, p: PaymentInput) {
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO invoice_payments (company_id, invoice_id, amount_cents, received_on, method, reference)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [invoiceId, p.amountCents, p.receivedOn, p.method, p.reference ?? null],
  );
}

/** Returns false if the invoice has no such payment. */
export async function removePayment(db: Queryable, companyId: string, invoiceId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    'DELETE FROM invoice_payments WHERE company_id = $1 AND invoice_id = $2 AND id = $3',
    [invoiceId, id],
  );
  return result.rowCount === 1;
}

/** Brings a sent invoice's paid amount and status in line with its payments and total. */
export async function settle(db: Queryable, companyId: string, id: string) {
  await tenantQuery(
    db,
    companyId,
    `UPDATE invoices i SET paid_cents = p.cents,
       status = CASE WHEN p.cents >= i.total_cents THEN 'paid' ELSE 'sent' END,
       paid_at = CASE WHEN p.cents >= i.total_cents THEN COALESCE(i.paid_at, now()) END
     FROM (SELECT COALESCE(sum(amount_cents), 0)::int AS cents
           FROM invoice_payments WHERE company_id = $1 AND invoice_id = $2) p
     WHERE i.company_id = $1 AND i.id = $2 AND i.status IN ('sent', 'paid')`,
    [id],
  );
}

/** Makes this the invoice's only private link and returns the hash it replaces. */
export async function setLink(db: Queryable, companyId: string, id: string, tokenHash: string): Promise<string | null> {
  const { rows } = await tenantQuery<{ link_token_hash: string | null }>(
    db,
    companyId,
    'SELECT link_token_hash FROM invoices WHERE company_id = $1 AND id = $2 FOR UPDATE',
    [id],
  );
  await tenantQuery(db, companyId, 'UPDATE invoices SET link_token_hash = $3 WHERE company_id = $1 AND id = $2', [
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
    'UPDATE invoices SET link_token_hash = $4 WHERE company_id = $1 AND id = $2 AND link_token_hash = $3',
    [id, failed, previous],
  );
}

export async function markEmailed(db: Queryable, companyId: string, id: string, to: string, isReminder: boolean) {
  await tenantQuery(
    db,
    companyId,
    `UPDATE invoices SET emailed_at = now(), emailed_to = $3, reminded_at = CASE WHEN $4 THEN now() ELSE reminded_at END
     WHERE company_id = $1 AND id = $2`,
    [id, to, isReminder],
  );
}

export async function remove(db: Queryable, companyId: string, id: string) {
  await tenantQuery(db, companyId, 'DELETE FROM invoices WHERE company_id = $1 AND id = $2', [id]);
}

export async function customerHasInvoices(db: Queryable, companyId: string, customerId: string): Promise<boolean> {
  const result = await tenantQuery(
    db,
    companyId,
    'SELECT 1 FROM invoices WHERE company_id = $1 AND customer_id = $2 LIMIT 1',
    [customerId],
  );
  return result.rows.length > 0;
}

/** What is still owed, and what came in this month, including parts of invoices. */
export interface InvoiceSummary {
  unpaidCount: number;
  unpaidCents: number;
  overdueCount: number;
  overdueCents: number;
  paidThisMonthCents: number;
}

export async function summarize(db: Queryable, companyId: string, timeZone: string): Promise<InvoiceSummary> {
  const overdue = `status = 'sent' AND due_on < (now() AT TIME ZONE $2::text)::date`;
  const owed = (filter: string) => `COALESCE(sum(total_cents - paid_cents) FILTER (WHERE ${filter}), 0)::float8`;
  const month = `date_trunc('month', now() AT TIME ZONE $2::text)`;
  const { rows } = await tenantQuery<InvoiceSummary>(
    db,
    companyId,
    `SELECT count(*) FILTER (WHERE status = 'sent')::int AS "unpaidCount", ${owed(`status = 'sent'`)} AS "unpaidCents",
            count(*) FILTER (WHERE ${overdue})::int AS "overdueCount", ${owed(overdue)} AS "overdueCents",
            (SELECT COALESCE(sum(amount_cents), 0)::float8 FROM invoice_payments
              WHERE company_id = $1 AND received_on >= ${month} AND received_on < ${month} + interval '1 month'
            ) AS "paidThisMonthCents"
     FROM invoices WHERE company_id = $1`,
    [timeZone],
  );
  return rows[0]!;
}

/** Whether money is still owed after the due date, by the date in that time zone. */
export async function isPastDue(db: Queryable, companyId: string, id: string, timeZone: string): Promise<boolean> {
  const { rowCount } = await tenantQuery(
    db,
    companyId,
    `SELECT 1 FROM invoices WHERE company_id = $1 AND id = $2 AND status = 'sent' AND due_on < (now() AT TIME ZONE $3::text)::date`,
    [id, timeZone],
  );
  return rowCount === 1;
}
