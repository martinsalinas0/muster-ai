import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { runInBackground } from '../../lib/background.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, emailFailed, invalidInvitation, notFound, tooManyRequests } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { generateOpaqueToken, hashOpaqueToken } from '../../lib/tokens.ts';
import { INVITE_TTL_DAYS, accessRequestEmail, inviteEmail } from './company-requests.emails.ts';
import * as repo from './company-requests.repo.ts';
import type { AccessRequestInput, ListCompanyRequestsInput } from './company-requests.schemas.ts';

/** Through the form, from everyone together. */
export const MAX_FROM_FORM_PER_DAY = 100;
export const MAX_NOTICES_PER_DAY = 20;

/**
 * From the public form. The answer never says whether the email has a login or
 * asked before.
 */
export async function requestAccess(input: AccessRequestInput) {
  const sent = { sent: true as const };
  // Looks the same, so whoever wrote the program does not notice.
  if (input.website) return sent;
  if ((await repo.countToday(pool)) >= MAX_FROM_FORM_PER_DAY) throw tooManyRequests();
  const id = await repo.insertFromForm(pool, input);
  if (id) {
    runInBackground('company request notice', async () => {
      if (!(await repo.markNotified(pool, id, MAX_NOTICES_PER_DAY))) return;
      for (const to of await repo.operatorEmails(pool)) {
        // On its own, so that one bad address does not stop the others.
        runInBackground('company request notice', () => mailer.send(accessRequestEmail(to, id)));
      }
    });
  }
  return sent;
}

/** What the set-up page starts with. */
export async function getInvitation(token: string) {
  const invitation = await repo.findInvitation(pool, hashOpaqueToken(token));
  if (!invitation) throw invalidInvitation();
  const { email, firstName, lastName, companyName } = invitation;
  return { email, firstName, lastName, companyName };
}

export async function list(q: ListCompanyRequestsInput) {
  const { items, total } = await repo.list(pool, q);
  return paginated(items, q, total);
}

export async function get(id: string, db: Queryable = pool, options?: { forUpdate: boolean }) {
  const request = await repo.findById(db, id, options);
  if (!request) throw notFound('Company request');
  return request;
}

/** Makes a new link, which stops an earlier one. Returns the token to send. */
export async function issueInvitation(client: Queryable, id: string): Promise<string> {
  const request = await get(id, client, { forUpdate: true });
  if (request.status === 'joined') throw conflict('This company has already joined');
  if (request.hasLogin) throw conflict('This email already has a login');
  const { token, hash } = generateOpaqueToken();
  await repo.setInvitation(client, id, { tokenHash: hash, ttlDays: INVITE_TTL_DAYS });
  return token;
}

/** Sent before the change is saved, so a failed email leaves everything as it was. */
async function sendInvitation(client: Queryable, id: string) {
  const token = await issueInvitation(client, id);
  const request = await get(id, client);
  try {
    await mailer.send(inviteEmail(request.email, token));
  } catch (err) {
    console.error('Company invitation failed', err);
    throw emailFailed();
  }
  return request;
}

export const invite = (id: string) => withTransaction((client) => sendInvitation(client, id));

/** Invites someone by email, whether or not they asked. */
export const inviteByEmail = (email: string) =>
  withTransaction(async (client) => sendInvitation(client, await repo.findOrInsert(client, email)));

export async function update(id: string, status: 'new' | 'declined') {
  return withTransaction(async (client) => {
    if ((await get(id, client, { forUpdate: true })).status === 'joined') throw conflict('This company has already joined');
    await repo.setStatus(client, id, status);
    return get(id, client);
  });
}

/** Deletes only the request. A company made from it stays. */
export async function remove(id: string) {
  if (!(await repo.remove(pool, id))) throw notFound('Company request');
  return { id };
}
