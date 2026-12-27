import { randomBytes } from 'node:crypto';
import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { env } from '../../config/env.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { runInBackground } from '../../lib/background.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, invalidReference, notFound, tooManyRequests } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findRequestLink, setRequestLink, type RequestLink } from '../company/company.repo.ts';
import { insert as insertCustomer } from '../customers/customers.repo.ts';
import { noticeRecipients } from '../users/users.repo.ts';
import { newRequestEmail } from './work-requests.emails.ts';
import * as repo from './work-requests.repo.ts';
import type {
  CreateWorkRequestInput,
  ListWorkRequestsInput,
  PublicWorkRequestInput,
  SetCustomerInput,
  UpdateLinkInput,
} from './work-requests.schemas.ts';

/** Through the link, for the whole company. Customers have their own limit, so strangers cannot use theirs up. */
export const MAX_FROM_LINK_PER_DAY = 100;
export const MAX_PER_CUSTOMER_PER_DAY = 20;
export const MAX_NOTICES_PER_DAY = 20;

const visibility = (auth: AuthContext, scope: Scope): repo.Visibility =>
  scope === 'own' ? { ownUserId: auth.userId } : {};

/** A customer sees what they asked and the answer, not what the company does with it. */
function present(request: repo.WorkRequest, scope: Scope) {
  if (scope === 'all') return request;
  const { id, description, preferredTime, placeLabel, status, createdAt } = request;
  return { id, description, preferredTime, placeLabel, status, createdAt };
}

export async function list(auth: AuthContext, scope: Scope, q: ListWorkRequestsInput) {
  const { items, total } = await repo.list(pool, auth.companyId, q, visibility(auth, scope));
  return paginated(
    items.map((request) => present(request, scope)),
    q,
    total,
  );
}

/** For the company, with the customers it may be from while that is not settled. */
async function load(db: Queryable, companyId: string, id: string) {
  const request = await repo.findById(db, companyId, id);
  if (!request) throw notFound('Request');
  return { ...request, matches: request.customerId ? [] : await repo.findMatches(db, companyId, request) };
}

export async function get(auth: AuthContext, scope: Scope, id: string) {
  if (scope === 'all') return load(pool, auth.companyId, id);
  const request = await repo.findById(pool, auth.companyId, id, visibility(auth, scope));
  if (!request) throw notFound('Request');
  return present(request, scope);
}

/** Emails the owners, and admins if turned on. Call it only once the request is saved. */
function tellCompany(companyId: string, id: string) {
  runInBackground('new work request notice', async () => {
    if (!(await repo.markNotified(pool, companyId, id, MAX_NOTICES_PER_DAY))) return;
    for (const to of await noticeRecipients(pool, companyId)) {
      // On its own, so that one bad address does not stop the others.
      runInBackground('new work request notice', () => mailer.send(newRequestEmail(to, id)));
    }
  });
}

/** From a customer who is logged in. */
export async function create(auth: AuthContext, input: CreateWorkRequestInput) {
  if ((await repo.countToday(pool, auth.companyId, auth.userId)) >= MAX_PER_CUSTOMER_PER_DAY) throw tooManyRequests();
  const id = await repo.insertFromCustomer(pool, auth.companyId, auth.userId, input);
  if (!id) throw input.placeId ? invalidReference('placeId') : notFound('Customer');
  tellCompany(auth.companyId, id);
  return get(auth, 'own', id);
}

/** From the public link. The sender learns only that it arrived. */
export async function createFromLink(companyId: string, input: PublicWorkRequestInput) {
  const sent = { sent: true as const };
  // Looks the same, so whoever wrote the program does not notice.
  if (input.website) return sent;
  if ((await repo.countToday(pool, companyId)) >= MAX_FROM_LINK_PER_DAY) throw tooManyRequests();
  const id = await repo.insertFromLink(pool, companyId, {
    firstName: input.firstName ?? null,
    lastName: input.lastName ?? null,
    businessName: input.businessName ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2 ?? null,
    city: input.city ?? null,
    state: input.state ?? null,
    postalCode: input.postalCode ?? null,
    description: input.description,
    preferredTime: input.preferredTime ?? null,
  });
  tellCompany(companyId, id);
  return sent;
}

/** Locks the request, so that two people at once cannot both act on it. */
async function lock(db: Queryable, companyId: string, id: string) {
  const request = await repo.findById(db, companyId, id, {}, { forUpdate: true });
  if (!request) throw notFound('Request');
  return request;
}

const isUsed = (request: repo.WorkRequest) => request.jobId !== null || request.quoteId !== null;

/** Declines a request, or puts it back. One whose job or quote was deleted can be put back too. */
export async function update({ companyId }: AuthContext, id: string, status: 'new' | 'declined') {
  return withTransaction(async (client) => {
    if (isUsed(await lock(client, companyId, id))) throw conflict('This request already has a job or quote');
    await repo.setStatus(client, companyId, id, status);
    return load(client, companyId, id);
  });
}

export async function setCustomer({ companyId }: AuthContext, id: string, input: SetCustomerInput) {
  return withTransaction(async (client) => {
    const request = await lock(client, companyId, id);
    if (request.status !== 'new') throw conflict('This request is no longer new');
    if (request.fromCustomer && request.customerId) throw conflict('This request came from a customer login');
    if ('create' in input) {
      // Someone else may have added them a moment ago.
      if (request.customerId) throw conflict('This request already has a customer');
      const { firstName, lastName, businessName, email, phone } = request;
      const { addressLine1, addressLine2, city, state, postalCode } = request;
      const customer = await insertCustomer(client, companyId, {
        ...{ userId: null, firstName, lastName, businessName, email, phone },
        ...{ addressLine1, addressLine2, city, state, postalCode, notes: null },
      });
      await repo.setCustomer(client, companyId, id, customer.id);
    } else {
      if (!(await belongsToCompany(client, companyId, 'customers', input.customerId))) throw invalidReference('customerId');
      await repo.setCustomer(client, companyId, id, input.customerId);
    }
    return load(client, companyId, id);
  });
}

export async function remove({ companyId }: AuthContext, id: string) {
  if (!(await repo.remove(pool, companyId, id))) throw notFound('Request');
  return { id, deleted: true as const };
}

/**
 * For creating a job or quote from a request, in the same transaction: call it
 * first, then `finish` with what was made. Throws unless the request is still new.
 */
export async function claim(db: Queryable, companyId: string, id: string) {
  if (!(await belongsToCompany(db, companyId, 'work_requests', id))) throw invalidReference('workRequestId');
  const request = await lock(db, companyId, id);
  if (request.status !== 'new') throw conflict('This request was already answered');
}

export const finish = repo.setOutcome;

const presentLink = ({ code, isOn }: RequestLink) => ({ isOn, url: code && `${env.appUrl}/request/${code}` });

export const getLink = async ({ companyId }: AuthContext) => presentLink(await findRequestLink(pool, companyId));

/** Turns the link on or off, or replaces it, which stops the old one. */
export async function updateLink({ companyId }: AuthContext, { isOn, replace }: UpdateLinkInput) {
  return withTransaction(async (client) => {
    const link = await findRequestLink(client, companyId, { forUpdate: true });
    // Long enough that nobody finds one by guessing.
    const code = replace || !link.code ? randomBytes(12).toString('base64url') : link.code;
    return presentLink(await setRequestLink(client, companyId, { code, isOn: isOn ?? link.isOn }));
  });
}
