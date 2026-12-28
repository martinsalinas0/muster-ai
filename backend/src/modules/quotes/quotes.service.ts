import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { runInBackground } from '../../lib/background.ts';
import { forgetCustomerEmail, recordCustomerEmail } from '../../lib/customer-emails.ts';
import { mailer } from '../../lib/email.ts';
import { MAX_JOB_ADDRESS } from '../../lib/addresses.ts';
import { conflict, emailFailed, invalidReference, notFound, validationError } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { generateOpaqueToken } from '../../lib/tokens.ts';
import { findDetails } from '../company/company.repo.ts';
import { checkDeposit, checkedTotals, chosenDiscount, priced } from '../invoices/invoices.totals.ts';
import { record as recordJobChange } from '../jobs/jobs.history.ts';
import { insert as insertJob } from '../jobs/jobs.repo.ts';
import { findMain as findMainPlace } from '../places/places.repo.ts';
import { choosePlace } from '../places/places.service.ts';
import { isForeignKeyViolation, noticeRecipients } from '../users/users.repo.ts';
import { claim, finish } from '../work-requests/work-requests.service.ts';
import { quoteAnsweredEmail, quoteEmail, quoteReminderEmail } from './quotes.emails.ts';
import { nameOf } from '../users/caller.ts';
import * as repo from './quotes.repo.ts';
import type { CreateQuoteInput, ListQuotesInput, UpdateQuoteInput } from './quotes.schemas.ts';

const visibility = (auth: AuthContext, scope: Scope): repo.Visibility =>
  scope === 'own' ? { ownUserId: auth.userId } : {};

/** A customer is not told which address their quote was emailed to. */
function present<T extends repo.Quote>(quote: T, scope: Scope) {
  if (scope === 'all') return quote;
  const { customerEmail: _, emailedAt: _at, emailedTo: _to, remindedAt: _r, ...visible } = quote;
  return visible;
}

async function load(db: Queryable, companyId: string, id: string, vis: repo.Visibility = {}) {
  const quote = await repo.findById(db, companyId, id, vis);
  if (!quote) throw notFound('Quote');
  const company = (await findDetails(db, companyId))!;
  return { ...quote, company, items: await repo.listItems(db, companyId, id) };
}

export async function list(auth: AuthContext, scope: Scope, q: ListQuotesInput) {
  const { items, total } = await repo.list(pool, auth.companyId, q, visibility(auth, scope));
  return paginated(
    items.map((quote) => present(quote, scope)),
    q,
    total,
  );
}

export const get = async (auth: AuthContext, scope: Scope, id: string) =>
  present(await load(pool, auth.companyId, id, visibility(auth, scope)), scope);

/** What the holder of a private link sees: the quote itself, without any ids. */
export async function getForLink(companyId: string, id: string) {
  const quote = await load(pool, companyId, id);
  const { number, title, status, revision, customerName, customerAddress, workAddress, issuedOn, expiresOn, answeredAt } = quote;
  const { company, items, message, taxMillipercent, subtotalCents, taxCents, totalCents, depositCents } = quote;
  const { discountMillipercent, discountCents } = quote;
  return {
    ...{ company, number, title, status, revision, customerName, customerAddress, workAddress, issuedOn, expiresOn, answeredAt },
    ...{ items, message, taxMillipercent, subtotalCents, discountMillipercent, discountCents, taxCents, totalCents, depositCents },
  };
}

function checkDates(issuedOn: string, expiresOn: string) {
  // Dates in this form sort as text.
  if (expiresOn < issuedOn) {
    throw validationError([{ path: 'expiresOn', message: 'expiresOn must not be before issuedOn' }]);
  }
}

/** A customer deleted after the check is caught by the foreign key. */
function mapReferenceError(err: unknown): unknown {
  if (!isForeignKeyViolation(err)) return err;
  const { constraint } = err as { constraint?: string };
  if (constraint === 'quotes_place_fkey') return invalidReference('placeId');
  return constraint === 'quotes_company_id_customer_id_fkey' ? invalidReference('customerId') : err;
}

/** Creates a draft, perhaps from a work request, which it then answers. */
export async function create(auth: AuthContext, input: CreateQuoteInput) {
  const { companyId } = auth;
  checkDates(input.issuedOn, input.expiresOn);
  const items = priced(input.items);
  const taxMillipercent = input.taxMillipercent ?? 0;
  const discount = chosenDiscount(input);
  const totals = checkedTotals(items, taxMillipercent, discount);
  checkDeposit(input.depositCents ?? null, totals.totalCents);
  try {
    return await withTransaction(async (client) => {
      if (input.workRequestId) await claim(client, companyId, input.workRequestId);
      if (!(await belongsToCompany(client, companyId, 'customers', input.customerId))) {
        throw invalidReference('customerId');
      }
      if (input.placeId) await choosePlace(client, auth, input.customerId, input.placeId);
      const id = await repo.insert(client, companyId, {
        customerId: input.customerId,
        placeId: input.placeId ?? null,
        title: input.title,
        issuedOn: input.issuedOn,
        expiresOn: input.expiresOn,
        message: input.message ?? null,
        taxMillipercent,
        depositCents: input.depositCents ?? null,
        ...discount,
        ...totals,
      });
      await repo.replaceItems(client, companyId, id, items);
      if (input.workRequestId) {
        await finish(client, companyId, input.workRequestId, { customerId: input.customerId, quoteId: id });
      }
      return load(client, companyId, id);
    });
  } catch (err) {
    throw mapReferenceError(err);
  }
}

/** Locks the quote, so that two changes at once cannot both pass the status checks. */
async function lock(db: Queryable, companyId: string, id: string, vis: repo.Visibility = {}) {
  const quote = await repo.findById(db, companyId, id, vis, { forUpdate: true });
  if (!quote) throw notFound('Quote');
  return quote;
}

/** Edits a quote that is not accepted. Given items replace all the old ones. */
export async function update(auth: AuthContext, id: string, input: UpdateQuoteInput) {
  const { companyId } = auth;
  try {
    return await withTransaction(async (client) => {
      const quote = await lock(client, companyId, id);
      if (quote.status === 'accepted') throw conflict('An accepted quote cannot be edited');

      const { items: newItems, ...changes } = input;
      if (input.customerId && input.customerId !== quote.customerId) {
        if (quote.status === 'sent') throw conflict('The customer cannot change once a quote is sent');
        if (!(await belongsToCompany(client, companyId, 'customers', input.customerId))) {
          throw invalidReference('customerId');
        }
      }
      const customerId = input.customerId ?? quote.customerId;
      if (input.placeId) await choosePlace(client, auth, customerId, input.placeId, quote.placeId);
      // A new customer leaves the old one's place behind.
      else if (customerId !== quote.customerId) changes.placeId = null;
      checkDates(input.issuedOn ?? quote.issuedOn, input.expiresOn ?? quote.expiresOn);

      const items = newItems ? priced(newItems) : await repo.listItems(client, companyId, id);
      const discount = chosenDiscount(input, quote);
      const totals = checkedTotals(items, input.taxMillipercent ?? quote.taxMillipercent, discount);
      checkDeposit(input.depositCents === undefined ? quote.depositCents : input.depositCents, totals.totalCents);
      await repo.update(client, companyId, id, { ...changes, ...discount, ...totals });
      if (newItems) await repo.replaceItems(client, companyId, id, items);
      return load(client, companyId, id);
    });
  } catch (err) {
    throw mapReferenceError(err);
  }
}

/** Shows a draft to the customer without emailing it. */
export function send({ companyId }: AuthContext, id: string) {
  return withTransaction(async (client) => {
    const quote = await lock(client, companyId, id);
    if (quote.status !== 'draft') throw conflict('Only a draft can be marked as sent');
    await repo.markSent(client, companyId, id);
    return load(client, companyId, id);
  });
}

export const QUOTE_ANSWERS = ['accept', 'decline'] as const;
export type QuoteAnswer = (typeof QUOTE_ANSWERS)[number];

/** True once the quote's last day is over everywhere, since the customer's time zone is not known. */
const isOver = (expiresOn: string) =>
  expiresOn < new Date(Date.now() - 12 * 3_600_000).toISOString().slice(0, 10);

const MAX_JOB_DESCRIPTION = 5000;

/**
 * Creates the job of an accepted quote. Contractors can read a job's
 * description, so it lists the work without the prices or the message.
 */
async function createJob(db: Queryable, companyId: string, quote: repo.Quote, byName: string | null): Promise<string> {
  const items = await repo.listItems(db, companyId, quote.id);
  const place = quote.placeId ?? (await findMainPlace(db, companyId, quote.customerId))?.id ?? null;
  const job = await insertJob(db, companyId, {
    customerId: quote.customerId,
    contractorId: null,
    assignedEmployeeId: null,
    title: quote.title,
    description: items
      .map((item) => (item.quantity === 1 ? item.description : `${item.quantity} x ${item.description}`))
      .join('\n')
      .slice(0, MAX_JOB_DESCRIPTION),
    status: 'new',
    scheduledStart: null,
    scheduledEnd: null,
    placeId: place,
    serviceAddress: (quote.workAddress ?? quote.customerAddress)?.slice(0, MAX_JOB_ADDRESS) ?? null,
    amountCents: quote.totalCents,
    completedAt: null,
    repeat: null,
    callbackOfId: null,
  });
  await recordJobChange(db, companyId, job.id, {
    byName,
    action: 'created',
    changes: [{ field: 'quote', from: null, to: quote.number }],
  });
  return job.id;
}

/** Accepts a sent quote, which creates its job, or declines it. Returns the quote as it was. */
async function settle(
  db: Queryable,
  companyId: string,
  id: string,
  { answer, revision, by, byName, vis }: {
    answer: QuoteAnswer;
    revision: number;
    by: 'customer' | 'company';
    /** Null for the holder of a private link. */
    byName: string | null;
    vis?: repo.Visibility;
  },
) {
  const quote = await lock(db, companyId, id, vis);
  if (quote.status === 'draft') throw conflict('Send the quote before recording an answer');
  if (quote.status !== 'sent') throw conflict(`This quote was already ${quote.status}`);
  if (quote.revision !== revision) throw conflict('This quote has changed. Reload the page to see the new version');
  if (answer === 'accept' && by === 'customer' && isOver(quote.expiresOn)) throw conflict('This quote has expired');
  const jobId = answer === 'accept' ? await createJob(db, companyId, quote, byName) : null;
  await repo.setAnswer(db, companyId, id, { status: answer === 'accept' ? 'accepted' : 'declined', by, jobId });
  return quote;
}

/** Emails the owners, and admins if turned on. Call it only once the answer is saved. */
function tellCompany(companyId: string, quote: repo.Quote, answer: QuoteAnswer) {
  runInBackground('quote answered notice', async () => {
    for (const to of await noticeRecipients(pool, companyId)) {
      // On its own, so that one bad address does not stop the others.
      runInBackground('quote answered notice', () =>
        mailer.send(quoteAnsweredEmail(to, quote, answer === 'accept' ? 'accepted' : 'declined')),
      );
    }
  });
}

/** The customer's own answer, or one an owner or admin records for them. */
export async function answer(auth: AuthContext, scope: Scope, id: string, choice: QuoteAnswer, revision: number) {
  const by = scope === 'own' ? 'customer' : 'company';
  const { before, after } = await withTransaction(async (client) => ({
    before: await settle(client, auth.companyId, id, {
      answer: choice,
      revision,
      by,
      byName: await nameOf(client, auth),
      vis: visibility(auth, scope),
    }),
    after: await load(client, auth.companyId, id),
  }));
  if (by === 'customer') tellCompany(auth.companyId, before, choice);
  return present(after, scope);
}

/** An answer from the holder of a private link. */
export async function answerForLink(companyId: string, id: string, choice: QuoteAnswer, revision: number) {
  const quote = await withTransaction((client) =>
    settle(client, companyId, id, { answer: choice, revision, by: 'customer', byName: null }),
  );
  tellCompany(companyId, quote, choice);
  return getForLink(companyId, id);
}

/**
 * Emails the customer a private link, which replaces any earlier one. A draft
 * becomes sent, but only once the email has left. With a time zone, which decides what
 * today is, it asks about a quote that is still waiting for an answer.
 */
export async function email({ companyId }: AuthContext, id: string, to: string, remindIn?: string) {
  const { token, hash } = generateOpaqueToken();
  const { quote, previous, noteId, company } = await withTransaction(async (client) => {
    const quote = await lock(client, companyId, id);
    if (quote.status === 'accepted' || quote.status === 'declined') {
      throw conflict(`This quote was already ${quote.status}`);
    }
    if (remindIn && !(await repo.isWaiting(client, companyId, id, remindIn))) {
      throw conflict('Only a quote that is still waiting for an answer gets a reminder');
    }
    const noteId = await recordCustomerEmail(client, companyId, id);
    const previous = await repo.setLink(client, companyId, id, hash);
    return { quote, previous, noteId, company: await findDetails(client, companyId) };
  });
  try {
    await mailer.send((remindIn ? quoteReminderEmail : quoteEmail)(to, company!.name, quote, token));
  } catch (err) {
    console.error('Could not email a quote', err);
    await repo.restoreLink(pool, companyId, id, hash, previous);
    await forgetCustomerEmail(pool, companyId, noteId);
    throw emailFailed();
  }
  return withTransaction(async (client) => {
    await lock(client, companyId, id);
    await repo.markSent(client, companyId, id);
    await repo.markEmailed(client, companyId, id, to, remindIn !== undefined);
    return load(client, companyId, id);
  });
}

/** Deletes a draft. Anything the customer was sent stays on record. */
export async function remove({ companyId }: AuthContext, id: string) {
  await withTransaction(async (client) => {
    const quote = await lock(client, companyId, id);
    if (quote.status !== 'draft') throw conflict('Only a draft can be deleted. Mark the quote as declined instead');
    await repo.remove(client, companyId, id);
  });
  return { id, deleted: true as const };
}
