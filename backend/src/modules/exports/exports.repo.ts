import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { Range } from './exports.schemas.ts';

export const BATCH = 2000;

interface InvoicePart {
  number: number;
  issuedOn: string;
  customerName: string;
  status: 'sent' | 'paid' | 'void';
}

export interface InvoiceRow extends InvoicePart {
  dueOn: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
}

export interface LineRow extends InvoicePart {
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
  taxable: boolean;
}

export interface PaymentRow {
  receivedOn: string;
  number: number;
  customerName: string;
  amountCents: number;
  method: string | null;
  reference: string | null;
}

export interface CustomerRow {
  name: string;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
}

const INVOICE_PART = 'i.number, i.issued_on::text AS "issuedOn", cu.name AS "customerName", i.status';
const CUSTOMER = 'JOIN customers cu ON cu.company_id = i.company_id AND cu.id = i.customer_id';
// Drafts were never sent, so they are not in the books.
const ISSUED = `i.company_id = $1 AND i.status <> 'draft' AND i.issued_on BETWEEN $4::date AND $5::date`;

/** Reads one batch, starting after `offset` rows. Run every batch in one snapshot. */
type Read<T> = (db: Queryable, companyId: string, offset: number, range: Range) => Promise<T[]>;

const read =
  <T extends object>(sql: string): Read<T> =>
  async (db, companyId, offset, { from, to }) =>
    (await tenantQuery<T>(db, companyId, `${sql} LIMIT $2 OFFSET $3`, [BATCH, offset, from, to])).rows;

export const invoices = read<InvoiceRow>(
  `SELECT ${INVOICE_PART}, i.due_on::text AS "dueOn", i.subtotal_cents AS "subtotalCents", i.discount_cents AS "discountCents", i.tax_cents AS "taxCents",
          i.total_cents AS "totalCents", i.paid_cents AS "paidCents"
     FROM invoices i ${CUSTOMER} WHERE ${ISSUED} ORDER BY i.number`,
);

export const lines = read<LineRow>(
  `SELECT ${INVOICE_PART}, l.description, l.quantity::float8 AS quantity, l.unit_price_cents AS "unitPriceCents",
          l.amount_cents AS "amountCents", l.taxable
     FROM invoices i ${CUSTOMER} JOIN invoice_items l ON l.company_id = i.company_id AND l.invoice_id = i.id
    WHERE ${ISSUED} ORDER BY i.number, l.position`,
);

export const payments = read<PaymentRow>(
  `SELECT p.received_on::text AS "receivedOn", i.number, cu.name AS "customerName", p.amount_cents AS "amountCents",
          p.method, p.reference
     FROM invoice_payments p JOIN invoices i ON i.company_id = p.company_id AND i.id = p.invoice_id ${CUSTOMER}
    WHERE p.company_id = $1 AND p.received_on BETWEEN $4::date AND $5::date
    ORDER BY p.received_on, i.number, p.created_at, p.id`,
);

export async function customers(db: Queryable, companyId: string, offset: number): Promise<CustomerRow[]> {
  const { rows } = await tenantQuery<CustomerRow>(
    db,
    companyId,
    `SELECT name, first_name AS "firstName", last_name AS "lastName", business_name AS "businessName", email, phone,
            address_line1 AS "addressLine1", address_line2 AS "addressLine2", city, state, postal_code AS "postalCode"
       FROM customers WHERE company_id = $1 ORDER BY lower(name), id LIMIT $2 OFFSET $3`,
    [BATCH, offset],
  );
  return rows;
}
