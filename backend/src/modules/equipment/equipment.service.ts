import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { conflict, invalidReference, notFound, unauthorized } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { findUserById } from '../auth/auth.repo.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { jobVisibility } from '../jobs/jobs.service.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import * as repo from './equipment.repo.ts';
import type { CreateEquipmentInput, ListEquipmentInput, UpdateEquipmentInput } from './equipment.schemas.ts';

const MAX_PER_CUSTOMER = 200;

/** The notes are for staff. A customer is not told who keeps the record either. */
function present(auth: AuthContext, e: repo.Equipment) {
  if (auth.role !== 'customer' && auth.role !== 'contractor') return e;
  const { id, name, make, model, serialNumber, location, installedOn, warrantyUntil, isActive } = e;
  const shared = { id, name, make, model, serialNumber, location, installedOn, warrantyUntil, isActive };
  return auth.role === 'customer' ? shared : { ...shared, updatedByName: e.updatedByName, updatedAt: e.updatedAt };
}

export async function list(auth: AuthContext, scope: Scope, q: ListEquipmentInput) {
  const vis = jobVisibility(auth, scope);
  // Otherwise the answer would say what is on somebody else's job.
  if (q.jobId && !(await findJob(pool, auth.companyId, q.jobId, vis))) throw notFound('Job');
  const { items, total } = await repo.list(pool, auth.companyId, q, vis);
  return paginated(
    items.map((e) => present(auth, e)),
    q,
    total,
  );
}

export async function get(auth: AuthContext, scope: Scope, id: string, db: Queryable = pool) {
  const equipment = await repo.findById(db, auth.companyId, id, jobVisibility(auth, scope));
  if (!equipment) throw notFound('Equipment');
  return present(auth, equipment);
}

async function nameOf(db: Queryable, { companyId, userId }: AuthContext): Promise<string> {
  const user = await findUserById(db, companyId, userId);
  if (!user) throw unauthorized('User no longer exists');
  return user.name;
}

/** Adds equipment to a customer, or to the customer of a job, which it is then linked to. */
export async function create(auth: AuthContext, scope: Scope, input: CreateEquipmentInput) {
  const { companyId } = auth;
  const { jobId } = input;
  try {
    return await withTransaction(async (client) => {
      let customerId = input.customerId;
      if (jobId) {
        // Locked, so the job cannot move to another customer meanwhile.
        const job = await findJob(client, companyId, jobId, jobVisibility(auth, scope), { forUpdate: true });
        if (!job) throw invalidReference('jobId');
        customerId = job.customerId;
      }
      if (!customerId || !(await belongsToCompany(client, companyId, 'customers', customerId))) {
        throw invalidReference('customerId');
      }
      if ((await repo.countOf(client, companyId, customerId)) >= MAX_PER_CUSTOMER) {
        throw conflict(`There is room for ${MAX_PER_CUSTOMER} pieces of equipment here. Delete some first`);
      }
      const id = await repo.insert(client, companyId, {
        customerId,
        name: input.name,
        make: input.make ?? null,
        model: input.model ?? null,
        serialNumber: input.serialNumber ?? null,
        location: input.location ?? null,
        installedOn: input.installedOn ?? null,
        warrantyUntil: input.warrantyUntil ?? null,
        notes: input.notes ?? null,
        updatedByName: await nameOf(client, auth),
      });
      if (jobId) await repo.link(client, companyId, jobId, id);
      return get(auth, scope, id, client);
    });
  } catch (err) {
    // The customer was deleted meanwhile.
    if (isForeignKeyViolation(err)) throw invalidReference('customerId');
    throw err;
  }
}

export async function update(auth: AuthContext, scope: Scope, id: string, input: UpdateEquipmentInput) {
  return withTransaction(async (client) => {
    const change = { ...input, updatedByName: await nameOf(client, auth) };
    if (!(await repo.update(client, auth.companyId, id, change, jobVisibility(auth, scope)))) throw notFound('Equipment');
    return get(auth, scope, id, client);
  });
}

export async function remove({ companyId }: AuthContext, id: string) {
  if (!(await repo.remove(pool, companyId, id))) throw notFound('Equipment');
  return { id, deleted: true as const };
}

/** Chooses which of the customer's equipment a job is about, which shows it to the contractor. */
export async function attachToJob({ companyId }: AuthContext, jobId: string, equipmentIds: string[]) {
  await withTransaction(async (client) => {
    const job = await findJob(client, companyId, jobId, {}, { forUpdate: true });
    if (!job) throw notFound('Job');
    if (!(await repo.attach(client, companyId, job, equipmentIds))) throw invalidReference('equipmentIds');
  });
  return { equipmentIds };
}
