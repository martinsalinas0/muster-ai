import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { pool, withTransaction } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { invalidReference, notFound, validationError } from '../../lib/errors.ts';
import { listJobsSchema } from '../jobs/jobs.schemas.ts';
import * as jobs from '../jobs/jobs.service.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import { inOrder } from './routes.order.ts';
import * as repo from './routes.repo.ts';
import { MAX_STOPS, type GetRouteInput, type SaveRouteInput } from './routes.schemas.ts';

const MISSING = { employee: 'Employee', contractor: 'Contractor' } as const;

/** Whose route it is. A contractor has only their own. */
async function driverOf(auth: AuthContext, scope: Scope, { employeeId, contractorId }: GetRouteInput): Promise<repo.Driver> {
  if (scope === 'own') {
    const id = await repo.findContractorOf(pool, auth.companyId, auth.userId);
    if (!id || employeeId || (contractorId && contractorId !== id)) throw notFound('Route');
    return { kind: 'contractor', id };
  }
  if ((employeeId === undefined) === (contractorId === undefined)) {
    throw validationError([{ path: 'employeeId', message: 'Send either employeeId or contractorId' }]);
  }
  const driver: repo.Driver = employeeId ? { kind: 'employee', id: employeeId } : { kind: 'contractor', id: contractorId! };
  if (!(await belongsToCompany(pool, auth.companyId, `${driver.kind}s`, driver.id))) throw notFound(MISSING[driver.kind]);
  return driver;
}

/** The day's jobs by time, through the jobs service, so that everyone sees of a job only what they may. */
async function jobsOf(auth: AuthContext, scope: Scope, driver: repo.Driver, { day, timeZone }: GetRouteInput) {
  const { items } = await jobs.list(
    auth,
    scope,
    listJobsSchema.parse({
      day,
      timeZone,
      pageSize: MAX_STOPS,
      [driver.kind === 'employee' ? 'assignedEmployeeId' : 'contractorId']: driver.id,
    }),
  );
  return items.filter(({ status }) => status !== 'cancelled');
}

async function load(auth: AuthContext, scope: Scope, driver: repo.Driver, q: GetRouteInput) {
  const [byTime, saved] = await Promise.all([
    jobsOf(auth, scope, driver, q),
    repo.savedOrder(pool, auth.companyId, driver, q.day),
  ]);
  return { day: q.day, isReordered: saved.length > 0, stops: inOrder(byTime, saved) };
}

export const get = async (auth: AuthContext, scope: Scope, q: GetRouteInput) =>
  load(auth, scope, await driverOf(auth, scope, q), q);

/** Saves the order. It never changes when a job is. */
export async function save(auth: AuthContext, scope: Scope, { jobIds, ...q }: SaveRouteInput) {
  const driver = await driverOf(auth, scope, q);
  const known = new Set((await jobsOf(auth, scope, driver, q)).map(({ id }) => id));
  if (!jobIds.every((id) => known.has(id))) throw invalidReference('jobIds');
  try {
    await withTransaction(async (client) => {
      if (!(await repo.lockDriver(client, auth.companyId, driver))) throw notFound(MISSING[driver.kind]);
      await repo.saveOrder(client, auth.companyId, driver, q.day, jobIds);
    });
  } catch (err) {
    // The job was deleted meanwhile.
    throw isForeignKeyViolation(err) ? invalidReference('jobIds') : err;
  }
  return load(auth, scope, driver, q);
}
