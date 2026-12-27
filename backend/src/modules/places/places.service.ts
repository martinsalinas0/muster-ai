import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { MAX_JOB_ADDRESS } from '../../lib/addresses.ts';
import { conflict, forbidden, invalidReference, notFound } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { customerAccessOf } from '../customer-access/customer-access.service.ts';
import { record } from '../jobs/jobs.history.ts';
import { nameOf } from '../users/caller.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import * as repo from './places.repo.ts';
import type { CreatePlaceInput, ListPlacesInput, UpdatePlaceInput } from './places.schemas.ts';

const MAX_PER_CUSTOMER = 200;

/** Whether the caller, who is staff, may see addresses. Without that they get no places at all. */
const seesPlaces = async (db: Queryable, auth: AuthContext) => (await customerAccessOf(db, auth)).address;

export async function list(auth: AuthContext, scope: Scope, customerId: string, q: ListPlacesInput) {
  if (scope !== 'all') throw forbidden();
  if (!(await belongsToCompany(pool, auth.companyId, 'customers', customerId))) throw notFound('Customer');
  if (!(await seesPlaces(pool, auth))) return paginated([], q, 0);
  const { items, total } = await repo.list(pool, auth.companyId, { customerId }, q);
  return paginated(items, q, total);
}

export async function get(auth: AuthContext, scope: Scope, customerId: string, id: string, db: Queryable = pool) {
  if (scope !== 'all') throw forbidden();
  const place = (await seesPlaces(db, auth)) && (await repo.findById(db, auth.companyId, customerId, id));
  if (!place) throw notFound('Place');
  return place;
}

/** For customers: what their places are called and where they are, and nothing the company noted. */
export async function listOwn(auth: AuthContext, q: ListPlacesInput) {
  const { items, total } = await repo.list(pool, auth.companyId, { userId: auth.userId }, q);
  return paginated(
    items.map(({ id, isMain, label, name, address }) => ({ id, isMain, label, name, address })),
    q,
    total,
  );
}

export async function create(auth: AuthContext, customerId: string, input: CreatePlaceInput) {
  const { companyId } = auth;
  try {
    return await withTransaction(async (client) => {
      if (!(await belongsToCompany(client, companyId, 'customers', customerId))) throw notFound('Customer');
      if ((await repo.countOf(client, companyId, customerId)) >= MAX_PER_CUSTOMER) {
        throw conflict(`There is room for ${MAX_PER_CUSTOMER} places here`);
      }
      return get(auth, 'all', customerId, await repo.insert(client, companyId, customerId, input), client);
    });
  } catch (err) {
    // The customer was deleted meanwhile.
    if (isForeignKeyViolation(err)) throw notFound('Customer');
    throw err;
  }
}

const ADDRESS = ['addressLine1', 'addressLine2', 'city', 'state', 'postalCode'] as const;

export async function update(auth: AuthContext, customerId: string, id: string, input: UpdatePlaceInput) {
  return withTransaction(async (client) => {
    const place = await repo.findById(client, auth.companyId, customerId, id, { forUpdate: true });
    if (!place) throw notFound('Place');
    if (place.isMain && ADDRESS.some((field) => input[field] !== undefined)) {
      throw conflict('The main address is changed on the customer');
    }
    if (place.isMain && input.isActive === false) throw conflict('The main address cannot be taken off the list');
    await repo.update(client, auth.companyId, id, input);
    const updated = await get(auth, 'all', customerId, id, client);
    await followAddress(client, auth, id, place.address, updated.address);
    return updated;
  });
}

const forJob = (address: string | null) => address?.slice(0, MAX_JOB_ADDRESS) ?? null;

/**
 * After a place's address was corrected: unfinished jobs that had the old one
 * get the new one, so nobody is sent to the wrong door. Run in that transaction.
 */
export async function followAddress(db: Queryable, auth: AuthContext, placeId: string, from: string | null, to: string | null) {
  const [before, after] = [forJob(from), forJob(to)];
  if (!after || before === after) return;
  const jobs = await repo.moveJobs(db, auth.companyId, placeId, before, after);
  if (jobs.length === 0) return;
  const byName = await nameOf(db, auth);
  for (const job of jobs) {
    await record(db, auth.companyId, job.id, {
      byName,
      action: 'changed',
      changes: [{ field: 'serviceAddress', from: job.before, to: after }],
    });
  }
}

/**
 * The place someone chose for a job, a quote, or equipment, with its address
 * cut to what a job holds. Throws unless it is this customer's, still on the
 * list, and the caller may see addresses. `current` is what was already chosen.
 */
export async function choosePlace(db: Queryable, auth: AuthContext, customerId: string, id: string, current?: string | null) {
  const place = await repo.findById(db, auth.companyId, customerId, id);
  if (!place) throw invalidReference('placeId');
  if (id !== current) {
    if (!(await seesPlaces(db, auth))) throw forbidden();
    if (!place.isActive) throw conflict('This place was taken off the list');
  }
  return { ...place, address: forJob(place.address) };
}
