import type { AuthContext } from '../../auth/roles.ts';
import { withTransaction, type Queryable } from '../../db/pool.ts';
import { money, toCsv, type Cell } from '../../lib/csv.ts';
import * as repo from './exports.repo.ts';
import type { ExportKind, Range } from './exports.schemas.ts';

const STATUS = { sent: 'Unpaid', paid: 'Paid', void: 'Void' };
const METHODS: Record<string, string> = {
  cash: 'Cash',
  check: 'Check',
  card: 'Card',
  bank_transfer: 'Bank transfer',
  other: 'Other',
};

/** A void invoice is listed so that no number is missing, but counts as nothing in a sum. */
const counted = (status: string, cents: number) => money(status === 'void' ? 0 : cents);

/** Reads every batch from the same moment, so nothing is missed or doubled. */
async function all<T>(read: (db: Queryable, offset: number) => Promise<T[]>): Promise<T[]> {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const found: T[] = [];
    for (;;) {
      const batch = await read(client, found.length);
      for (const row of batch) found.push(row);
      if (batch.length < repo.BATCH) return found;
    }
  });
}

type Period = Exclude<ExportKind, 'customers'>;

const PERIODS: Record<Period, (companyId: string, range: Range) => Promise<Cell[][]>> = {
  invoices: async (companyId, range) => [
    ['Invoice', 'Invoice date', 'Due date', 'Customer', 'Status', 'Subtotal', 'Discount', 'Tax', 'Total', 'Paid', 'Still owed'],
    ...(await all((db, offset) => repo.invoices(db, companyId, offset, range))).map((i): Cell[] => [
      i.number,
      i.issuedOn,
      i.dueOn,
      i.customerName,
      STATUS[i.status],
      counted(i.status, i.subtotalCents),
      counted(i.status, i.discountCents),
      counted(i.status, i.taxCents),
      counted(i.status, i.totalCents),
      money(i.paidCents),
      counted(i.status, i.totalCents - i.paidCents),
    ]),
  ],
  'invoice-lines': async (companyId, range) => [
    ['Invoice', 'Invoice date', 'Customer', 'Status', 'Description', 'Quantity', 'Price each', 'Amount', 'Taxed'],
    ...(await all((db, offset) => repo.lines(db, companyId, offset, range))).map((l): Cell[] => [
      l.number,
      l.issuedOn,
      l.customerName,
      STATUS[l.status],
      l.description,
      l.quantity,
      money(l.unitPriceCents),
      counted(l.status, l.amountCents),
      l.taxable ? 'Yes' : 'No',
    ]),
  ],
  payments: async (companyId, range) => [
    ['Received', 'Invoice', 'Customer', 'Amount', 'Paid by', 'Reference'],
    ...(await all((db, offset) => repo.payments(db, companyId, offset, range))).map((p): Cell[] => [
      p.receivedOn,
      p.number,
      p.customerName,
      money(p.amountCents),
      p.method && (METHODS[p.method] ?? p.method),
      p.reference,
    ]),
  ],
};

export const forPeriod = async ({ companyId }: AuthContext, kind: Period, range: Range) =>
  toCsv(await PERIODS[kind](companyId, range));

/** Every customer, without the internal notes. */
export async function customers({ companyId }: AuthContext) {
  const rows = await all((db, offset) => repo.customers(db, companyId, offset));
  return toCsv([
    ['Name', 'First name', 'Last name', 'Business name', 'Email', 'Phone', 'Address', 'Apartment or suite', 'City', 'State', 'ZIP'],
    ...rows.map((c): Cell[] => [
      c.name,
      c.firstName,
      c.lastName,
      c.businessName,
      c.email,
      c.phone,
      c.addressLine1,
      c.addressLine2,
      c.city,
      c.state,
      c.postalCode,
    ]),
  ]);
}
