import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction } from '../../db/pool.ts';
import { conflict, invalidReference } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { nameOf } from '../users/caller.ts';
import * as repo from './contractor-pay.repo.ts';
import type { ListPayInput } from './contractor-pay.schemas.ts';

export async function list({ companyId }: AuthContext, q: ListPayInput) {
  const { items, total, totalCents } = await repo.list(pool, companyId, q);
  return { ...paginated(items.map(({ isOnJob: _, ...pay }) => pay), q, total), totalCents };
}

/**
 * A contractor's own pay. What the cost was described as is the company's own
 * note, so it stays out, and a job they were taken off can no longer be opened.
 */
export async function listOwn({ companyId, userId }: AuthContext, q: ListPayInput) {
  const { items, total, totalCents } = await repo.list(pool, companyId, q, { userId });
  const visible = items.map(({ id, jobId, jobTitle, jobStatus, completedAt, amountCents, paidOn, isOnJob }) => ({
    id,
    jobId: isOnJob ? jobId : null,
    jobTitle,
    jobStatus,
    completedAt,
    amountCents,
    paidOn,
  }));
  return { ...paginated(visible, q, total), totalCents };
}

/** All of them or none. Paying twice is refused, so two people at once do not both hand over the money. */
export async function setPaid(auth: AuthContext, ids: string[], paidOn: string | null) {
  const unique = [...new Set(ids)];
  await withTransaction(async (client) => {
    const found = await repo.lock(client, auth.companyId, unique);
    if (found.length !== unique.length) throw invalidReference('ids');
    if (paidOn && found.some(({ isPaid }) => isPaid)) throw conflict('Some of this was already marked as paid. Reload the page');
    await repo.setPaid(client, auth.companyId, unique, paidOn, await nameOf(client, auth));
  });
  return { ids: unique, paidOn };
}
