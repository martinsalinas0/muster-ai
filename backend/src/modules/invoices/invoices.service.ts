import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { conflict, invalidReference, notFound, validationError } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import * as repo from './invoices.repo.ts';
import type {
  CreateInvoiceInput,
  InvoiceItemInput,
  InvoiceStatus,
  ListInvoicesInput,
  UpdateInvoiceInput,
} from './invoices.schemas.ts';
import { MAX_CENTS, lineCents, totalsOf } from './invoices.totals.ts';

const visibility = (auth: AuthContext, scope: Scope): repo.Visibility =>
  scope === 'own' ? { ownUserId: auth.userId } : {};

async function load(db: Queryable, companyId: string, id: string, vis: repo.Visibility = {}) {
  const invoice = await repo.findById(db, companyId, id, vis);
  if (!invoice) throw notFound('Invoice');
  return { ...invoice, items: await repo.listItems(db, companyId, id) };
}

export async function list(auth: AuthContext, scope: Scope, q: ListInvoicesInput) {
  const { items, total } = await repo.list(pool, auth.companyId, q, visibility(auth, scope));
  return paginated(items, q, total);
}

export const get = (auth: AuthContext, scope: Scope, id: string) =>
  load(pool, auth.companyId, id, visibility(auth, scope));

const priced = (items: readonly InvoiceItemInput[]): repo.InvoiceItem[] =>
  items.map((item) => ({ ...item, amountCents: lineCents(item.quantity, item.unitPriceCents) }));

function checkedTotals(items: readonly repo.InvoiceItem[], taxMillipercent: number) {
  const totals = totalsOf(items, taxMillipercent);
  if (totals.totalCents > MAX_CENTS) throw validationError([{ path: 'items', message: 'The total is too large' }]);
  return totals;
}

function checkDates(issuedOn: string, dueOn: string) {
  // Dates in this form sort as text.
  if (dueOn < issuedOn) throw validationError([{ path: 'dueOn', message: 'dueOn must not be before issuedOn' }]);
}

/** Throws 422 unless the job belongs to this company and to the customer being billed. */
async function checkJob(db: Queryable, companyId: string, jobId: string, customerId: string) {
  const job = await findJob(db, companyId, jobId);
  if (job?.customerId !== customerId) throw invalidReference('jobId');
}

/** A reference deleted after the check is caught by the foreign key. */
function mapReferenceError(err: unknown): unknown {
  if (!isForeignKeyViolation(err)) return err;
  const constraint = (err as { constraint?: string }).constraint;
  if (constraint === 'invoices_company_id_customer_id_fkey') return invalidReference('customerId');
  if (constraint === 'invoices_company_id_job_id_fkey') return invalidReference('jobId');
  return err;
}

/** Creates a draft. */
export async function create({ companyId }: AuthContext, input: CreateInvoiceInput) {
  checkDates(input.issuedOn, input.dueOn);
  const items = priced(input.items);
  const taxMillipercent = input.taxMillipercent ?? 0;
  const totals = checkedTotals(items, taxMillipercent);
  try {
    return await withTransaction(async (client) => {
      if (!(await belongsToCompany(client, companyId, 'customers', input.customerId))) {
        throw invalidReference('customerId');
      }
      if (input.jobId) await checkJob(client, companyId, input.jobId, input.customerId);
      const id = await repo.insert(client, companyId, {
        customerId: input.customerId,
        jobId: input.jobId ?? null,
        issuedOn: input.issuedOn,
        dueOn: input.dueOn,
        message: input.message ?? null,
        taxMillipercent,
        ...totals,
      });
      await repo.replaceItems(client, companyId, id, items);
      return load(client, companyId, id);
    });
  } catch (err) {
    throw mapReferenceError(err);
  }
}

/** Locks the invoice, so that two changes at once cannot both pass the status checks. */
async function lock(db: Queryable, companyId: string, id: string) {
  const invoice = await repo.findById(db, companyId, id, {}, { forUpdate: true });
  if (!invoice) throw notFound('Invoice');
  return invoice;
}

/** Edits a draft or an unpaid invoice. Given items replace all the old ones. */
export async function update({ companyId }: AuthContext, id: string, input: UpdateInvoiceInput) {
  try {
    return await withTransaction(async (client) => {
      const invoice = await lock(client, companyId, id);
      if (invoice.status === 'paid') throw conflict('A paid invoice cannot be edited. Mark it as unpaid first');
      if (invoice.status === 'void') throw conflict('A void invoice cannot be edited');

      const { items: newItems, ...changes } = input;
      const customerId = input.customerId ?? invoice.customerId;
      if (customerId !== invoice.customerId) {
        if (invoice.status !== 'draft') throw conflict('The customer cannot change once an invoice is sent');
        if (!(await belongsToCompany(client, companyId, 'customers', customerId))) throw invalidReference('customerId');
      }
      const jobId = input.jobId === undefined ? invoice.jobId : input.jobId;
      if (jobId && (input.jobId || input.customerId)) await checkJob(client, companyId, jobId, customerId);
      checkDates(input.issuedOn ?? invoice.issuedOn, input.dueOn ?? invoice.dueOn);

      const items = newItems ? priced(newItems) : await repo.listItems(client, companyId, id);
      const totals = checkedTotals(items, input.taxMillipercent ?? invoice.taxMillipercent);
      await repo.update(client, companyId, id, { ...changes, ...totals });
      if (newItems) await repo.replaceItems(client, companyId, id, items);
      return load(client, companyId, id);
    });
  } catch (err) {
    throw mapReferenceError(err);
  }
}

const ACTIONS = {
  send: { from: 'draft', to: 'sent', refusal: 'Only a draft can be marked as sent' },
  'mark-paid': { from: 'sent', to: 'paid', refusal: 'Only an unpaid invoice that was sent can be marked as paid' },
  'mark-unpaid': { from: 'paid', to: 'sent', refusal: 'Only a paid invoice can be marked as unpaid' },
  void: {
    from: 'sent',
    to: 'void',
    refusal: 'Only an unpaid invoice that was sent can be voided. Delete a draft instead, or mark a paid one as unpaid first',
  },
} as const satisfies Record<string, { from: InvoiceStatus; to: InvoiceStatus; refusal: string }>;

export type InvoiceAction = keyof typeof ACTIONS;
export const INVOICE_ACTIONS = Object.keys(ACTIONS) as InvoiceAction[];

export function act({ companyId }: AuthContext, id: string, action: InvoiceAction) {
  const { from, to, refusal } = ACTIONS[action];
  return withTransaction(async (client) => {
    const invoice = await lock(client, companyId, id);
    if (invoice.status !== from) throw conflict(refusal);
    await repo.setStatus(client, companyId, id, to);
    return load(client, companyId, id);
  });
}

/** Deletes a draft. Anything sent must be voided instead, so that a record stays. */
export async function remove({ companyId }: AuthContext, id: string) {
  await withTransaction(async (client) => {
    const invoice = await lock(client, companyId, id);
    if (invoice.status !== 'draft') throw conflict('Only a draft can be deleted. Void the invoice instead');
    await repo.remove(client, companyId, id);
  });
  return { id, deleted: true as const };
}
