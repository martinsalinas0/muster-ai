import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { scopeFor, type Scope } from '../../auth/permissions.ts';
import { forgetCustomerEmail, recordCustomerEmail } from '../../lib/customer-emails.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, emailFailed, forbidden, invalidReference, notFound, validationError } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { removePhotoFiles } from '../../lib/photo-storage.ts';
import { copyToJob } from '../checklists/checklists.service.ts';
import { wasPaidOn } from '../contractor-pay/contractor-pay.repo.ts';
import { findById as findContractor } from '../contractors/contractors.repo.ts';
import { findDetails } from '../company/company.repo.ts';
import { customerAccessOf } from '../customer-access/customer-access.service.ts';
import { findById as findCustomer } from '../customers/customers.repo.ts';
import { findById as findEmployee } from '../employees/employees.repo.ts';
import { unlinkAll as unlinkEquipment } from '../equipment/equipment.repo.ts';
import { choosePlace } from '../places/places.service.ts';
import * as photos from '../photos/photos.repo.ts';
import { nameOf } from '../users/caller.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import { claim, finish } from '../work-requests/work-requests.service.ts';
import { onTheWayEmail, visitEmail, visitTime, type VisitNews } from './jobs.emails.ts';
import { changesBetween, record } from './jobs.history.ts';
import * as repo from './jobs.repo.ts';
import {
  REPEAT_ERROR,
  SCHEDULE_ERROR,
  isValidSchedule,
  type CreateJobInput,
  type CrewMember,
  type EmailCustomerInput,
  type JobStatus,
  type ListJobsInput,
  type UpdateJobInput,
} from './jobs.schemas.ts';

/** The jobs a caller may see: all of the company's, or only their own. */
export function jobVisibility(auth: AuthContext, scope: Scope): repo.Visibility {
  if (scope === 'all') return {};
  if (auth.role !== 'customer' && auth.role !== 'contractor') throw forbidden();
  return { own: { as: auth.role, userId: auth.userId } };
}

/** How a job repeats, what it puts right, and what was emailed about it, is for staff. */
function forOthers(all: repo.Job) {
  const { repeat: _, nextJobId: _n, callbackOfId: _c, callbackOfTitle: _t, visitEmailedAt: _a, visitEmailedStart: _s, visitEmailedEnd: _e, onTheWayEmailedAt: _w, reportEmailedAt: _r, ...job } = all;
  return job;
}

const isOver = (status: JobStatus) => status === 'completed' || status === 'cancelled';

/**
 * What the caller may see of these jobs. Owners and employees see everything.
 * A contractor never sees the amount, which is what the customer pays, but
 * gets the customer's name, what the company has switched on for contractors, and
 * who to call at the place and how to get in. A customer gets the names, and nothing
 * else, of who is coming, and of the place only what it is called.
 */
async function present(db: Queryable, auth: AuthContext, jobs: repo.Job[]) {
  const people = await repo.findPeople(db, auth.companyId, jobs);
  const access = auth.role === 'contractor' ? await customerAccessOf(db, auth) : null;
  const find = (id: string | null) => (id ? people.get(id) : undefined);
  return jobs.map((job) => {
    const customer = find(job.customerId);
    const customerName = customer?.name ?? null;
    if (access) {
      const { amountCents: _, crew: _crew, placeId: _p, place, ...visible } = forOthers(job);
      return {
        ...visible,
        place: place && { contactName: place.contactName, contactPhone: place.contactPhone, entryNote: place.entryNote },
        customerName,
        onTheWayEmailedAt: job.onTheWayEmailedAt,
        ...(access.phone && { customerPhone: customer?.phone ?? null }),
        ...(access.email && { customerEmail: customer?.email ?? null }),
        ...(access.address && { customerAddress: customer?.address ?? null }),
      };
    }
    const workers = {
      contractorName: find(job.contractorId)?.name ?? null,
      assignedEmployeeName: find(job.assignedEmployeeId)?.name ?? null,
    };
    const crew = job.crew.map((member) => ({ ...member, name: find(member.id)?.name ?? 'Unknown' }));
    return auth.role === 'customer'
      ? { ...forOthers(job), place: job.place && { label: job.place.label }, ...workers, crew: crew.map(({ name }) => ({ name })) }
      : { ...job, customerName, ...workers, crew };
  });
}

const presentOne = async (db: Queryable, auth: AuthContext, job: repo.Job) => (await present(db, auth, [job]))[0]!;

type References = Pick<UpdateJobInput, 'customerId' | 'contractorId' | 'assignedEmployeeId' | 'crew'>;

const CREW_TABLES = { employee: 'employees', contractor: 'contractors' } as const;

/** Throws 422 unless every given reference belongs to the company. */
async function checkReferences(db: Queryable, companyId: string, refs: References) {
  const checks = [
    ['customerId', 'customers', refs.customerId],
    ['contractorId', 'contractors', refs.contractorId],
    ['assignedEmployeeId', 'employees', refs.assignedEmployeeId],
  ] as const;
  for (const [field, table, id] of checks) {
    if (id && !(await belongsToCompany(db, companyId, table, id))) throw invalidReference(field);
  }
  for (const { kind, id } of refs.crew ?? []) {
    if (!(await belongsToCompany(db, companyId, CREW_TABLES[kind], id))) throw invalidReference('crew');
  }
}

/**
 * Throws 409 when a deactivated contractor or employee is newly assigned.
 * Someone deactivated later keeps the jobs they already have. Run after
 * checkReferences, which has already ruled out missing and foreign records.
 */
async function checkAssignees(db: Queryable, companyId: string, refs: References, current?: repo.Job) {
  const already = new Set([current?.contractorId, current?.assignedEmployeeId, ...(current?.crew ?? []).map(({ id }) => id)]);
  const added = (kind: CrewMember['kind'], main: string | null | undefined) =>
    [main, ...(refs.crew ?? []).filter((member) => member.kind === kind).map(({ id }) => id)].filter(
      (id): id is string => Boolean(id) && !already.has(id),
    );
  for (const id of added('contractor', refs.contractorId)) {
    const contractor = await findContractor(db, companyId, id);
    if (contractor && !contractor.isActive) throw conflict('Contractor has been deactivated');
  }
  for (const id of added('employee', refs.assignedEmployeeId)) {
    const employee = await findEmployee(db, companyId, id);
    if (employee && !employee.isActive) throw conflict('Employee has been deactivated');
  }
}

/** The crew without the main employee and contractor, who are already on the job. */
const besides = (crew: CrewMember[], main: Pick<repo.Job, 'contractorId' | 'assignedEmployeeId'>) =>
  crew.filter(({ id }) => id !== main.contractorId && id !== main.assignedEmployeeId);

/** A reference deleted after the check is caught by the foreign key. */
function mapReferenceError(err: unknown): unknown {
  if (!isForeignKeyViolation(err)) return err;
  const constraint = (err as { constraint?: string }).constraint ?? '';
  const field = (repo.REFERENCE_CONSTRAINTS as Record<string, string>)[constraint];
  return field ? invalidReference(field) : err;
}

export async function list(auth: AuthContext, scope: Scope, q: ListJobsInput) {
  // Would tell a customer that problems exist, and a contractor what others reported.
  if (scope === 'own' && q.view === 'problems') throw forbidden();
  if (scope === 'own' && q.callbackOfId) throw forbidden();
  const { items, total } = await repo.list(pool, auth.companyId, q, jobVisibility(auth, scope));
  return paginated(await present(pool, auth, items), q, total);
}

export async function get(auth: AuthContext, scope: Scope, id: string) {
  const job = await repo.findById(pool, auth.companyId, id, jobVisibility(auth, scope));
  if (!job) throw notFound('Job');
  return presentOne(pool, auth, job);
}

export async function create(auth: AuthContext, input: CreateJobInput) {
  const status = input.status ?? 'new';
  const profilePhotoIds = input.profilePhotoIds ?? [];
  if (profilePhotoIds.length > 0 && !scopeFor(auth.role, 'job_photos:attach')) throw forbidden();
  const { workRequestId } = input;
  if (workRequestId && !scopeFor(auth.role, 'work_requests:manage')) throw forbidden();
  try {
    return await withTransaction(async (client) => {
      if (workRequestId) await claim(client, auth.companyId, workRequestId);
      await checkReferences(client, auth.companyId, input);
      await checkAssignees(client, auth.companyId, input);
      const place = input.placeId ? await choosePlace(client, auth, input.customerId, input.placeId) : null;
      if (input.callbackOfId) await checkCallback(client, auth.companyId, input.callbackOfId, input.customerId);
      const inserted = await repo.insert(client, auth.companyId, {
        customerId: input.customerId,
        contractorId: input.contractorId ?? null,
        assignedEmployeeId: input.assignedEmployeeId ?? null,
        title: input.title,
        description: input.description ?? null,
        status,
        scheduledStart: input.scheduledStart ?? null,
        scheduledEnd: input.scheduledEnd ?? null,
        placeId: place?.id ?? null,
        serviceAddress: (input.serviceAddress === undefined ? place?.address : input.serviceAddress) ?? null,
        amountCents: input.amountCents ?? null,
        completedAt: status === 'completed' ? new Date() : null,
        repeat: input.repeat ?? null,
        callbackOfId: input.callbackOfId ?? null,
      });
      const crew = besides(input.crew ?? [], inserted);
      if (crew.length > 0) await repo.setCrew(client, auth.companyId, inserted.id, crew);
      const job = { ...inserted, crew };
      if (!(await photos.attach(client, auth.companyId, job, profilePhotoIds))) throw invalidReference('profilePhotoIds');
      if (input.checklistId) await copyToJob(client, auth.companyId, job.id, input.checklistId);
      if (workRequestId) {
        await finish(client, auth.companyId, workRequestId, { customerId: input.customerId, jobId: job.id });
      }
      const byName = await nameOf(client, auth);
      await record(client, auth.companyId, job.id, { byName, action: 'created' });
      const next = isOver(status) ? await repeat(client, auth, job.id, byName) : undefined;
      return presentOne(client, auth, next ?? job);
    });
  } catch (err) {
    throw mapReferenceError(err);
  }
}

/** Creates the next visit of a repeating job, and says so in its history. */
async function repeat(db: Queryable, auth: AuthContext, id: string, byName: string | null) {
  const job = await repo.createNext(db, auth.companyId, id);
  if (job?.nextJobId) await record(db, auth.companyId, job.nextJobId, { byName, action: 'repeated' });
  return job;
}

/** completedAt follows the status: set on entering completed, cleared on leaving. */
function completionChange(job: repo.Job, input: UpdateJobInput): { completedAt?: Date | null } {
  if (input.status === undefined || input.status === job.status) return {};
  return { completedAt: input.status === 'completed' ? new Date() : null };
}

/** A new place brings its address, unless one is given. A new customer leaves the old one's place behind. */
async function placeChange(db: Queryable, auth: AuthContext, job: repo.Job, input: UpdateJobInput) {
  const customerId = input.customerId ?? job.customerId;
  if (input.placeId) {
    const place = await choosePlace(db, auth, customerId, input.placeId, job.placeId);
    return place.id !== job.placeId && input.serviceAddress === undefined ? { serviceAddress: place.address } : {};
  }
  return customerId !== job.customerId ? { placeId: null } : {};
}

/** A callback goes back to a job of the same customer that is no callback itself. Held, so it stays that way. */
async function checkCallback(db: Queryable, companyId: string, originalId: string, customerId: string) {
  const original = await repo.findById(db, companyId, originalId, {}, { forUpdate: true });
  if (!original) throw invalidReference('callbackOfId');
  if (original.customerId !== customerId) throw conflict('A callback must be for the same customer as the first job');
  if (original.callbackOfId) throw conflict('That job is a callback itself. Choose the first job');
}

/** A new customer leaves the first job behind. */
async function callbackChange(db: Queryable, companyId: string, job: repo.Job, input: UpdateJobInput) {
  const customerId = input.customerId ?? job.customerId;
  const moves = customerId !== job.customerId;
  const original = input.callbackOfId === undefined ? (moves ? null : job.callbackOfId) : input.callbackOfId;
  const links = original !== null && original !== job.callbackOfId;
  if ((moves || links) && (await repo.hasCallbacks(db, companyId, job.id))) {
    throw conflict(moves ? 'This job has callbacks, so its customer cannot change' : 'This job has callbacks, so it cannot be one');
  }
  if (original === job.id) throw conflict('A job cannot be its own callback');
  if (original && (links || moves)) await checkCallback(db, companyId, original, customerId);
  return original === job.callbackOfId ? {} : { callbackOfId: original };
}

export async function update(auth: AuthContext, scope: Scope, id: string, input: UpdateJobInput) {
  try {
    return await withTransaction(async (client) => {
      const vis = jobVisibility(auth, scope);
      const job = await repo.findById(client, auth.companyId, id, vis, { forUpdate: true });
      if (!job) throw notFound('Job');

      const start = input.scheduledStart === undefined ? job.scheduledStart : input.scheduledStart;
      const end = input.scheduledEnd === undefined ? job.scheduledEnd : input.scheduledEnd;
      if (!isValidSchedule(start, end)) throw validationError([{ path: 'scheduledEnd', message: SCHEDULE_ERROR }]);

      if ((input.repeat === undefined ? job.repeat : input.repeat) && !start) {
        throw validationError([{ path: 'scheduledStart', message: REPEAT_ERROR }]);
      }
      if (input.repeat !== undefined && job.nextJobId) {
        throw conflict('The next job was already created. Change how that one repeats');
      }

      await checkReferences(client, auth.companyId, input);
      await checkAssignees(client, auth.companyId, input, job);
      const main = { contractorId: job.contractorId, assignedEmployeeId: job.assignedEmployeeId };
      if (input.contractorId !== undefined) main.contractorId = input.contractorId;
      if (input.assignedEmployeeId !== undefined) main.assignedEmployeeId = input.assignedEmployeeId;
      const crew = besides(input.crew ?? job.crew, main);
      if (input.crew || crew.length !== job.crew.length) await repo.setCrew(client, auth.companyId, id, crew);
      const updated = await repo.update(client, auth.companyId, id, {
        ...input,
        ...(await placeChange(client, auth, job, input)),
        ...(await callbackChange(client, auth.companyId, job, input)),
        ...completionChange(job, input),
        // A new customer has not been told anything yet.
        ...(input.customerId && input.customerId !== job.customerId && { ...repo.NEVER_EMAILED, ...repo.NO_REPORT }),
        ...(input.status && input.status !== 'completed' && repo.NO_REPORT),
      });
      if (!updated) throw notFound('Job');
      if (updated.customerId !== job.customerId) {
        await photos.hideFromNewCustomer(client, auth.companyId, id);
        await unlinkEquipment(client, auth.companyId, id);
      }
      // Only when the visit ends, so that deleting the next one really stops the repeating.
      const ends = isOver(updated.status) && (!isOver(job.status) || Boolean(input.repeat));
      const byName = await nameOf(client, auth);
      const changes = await changesBetween(client, auth.companyId, job, updated);
      if (changes.length > 0) await record(client, auth.companyId, id, { byName, action: 'changed', changes });
      const next = ends ? await repeat(client, auth, id, byName) : undefined;
      return presentOne(client, auth, next ?? updated);
    });
  } catch (err) {
    throw mapReferenceError(err);
  }
}

/** What an email about the visit should say, or throws 409 when there is nothing to tell. */
function newsOf(job: repo.Job): VisitNews {
  if (!job.scheduledStart) throw conflict('Give the job a start time first');
  if (job.status === 'completed') throw conflict('This job is already completed');
  if ((job.scheduledEnd ?? job.scheduledStart) < new Date()) throw conflict('This visit is in the past');
  if (job.status === 'cancelled') return 'cancelled';
  if (!job.visitEmailedStart) return 'booked';
  const same = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();
  const unchanged = same(job.visitEmailedStart, job.scheduledStart) && same(job.visitEmailedEnd, job.scheduledEnd);
  return unchanged ? 'booked' : 'moved';
}

/**
 * Emails the customer about the visit. The sender never learns the address,
 * which the company may have hidden from them.
 */
export async function emailCustomer(auth: AuthContext, scope: Scope, id: string, { kind, timeZone }: EmailCustomerInput) {
  const { companyId } = auth;
  const vis = jobVisibility(auth, scope);
  const { job, news, message, noteId, byName } = await withTransaction(async (client) => {
    const job = await repo.findById(client, companyId, id, vis, { forUpdate: true });
    if (!job) throw notFound('Job');
    const news = kind === 'visit' ? newsOf(job) : null;
    if (!news && isOver(job.status)) throw conflict('This job is already over');
    const to = (await findCustomer(client, companyId, job.customerId))?.email;
    if (!to) throw conflict('This customer has no email address');
    const { name } = (await findDetails(client, companyId))!;
    const message = news
      ? visitEmail(to, name, news, visitTime(job.scheduledStart!, job.scheduledEnd, timeZone))
      : onTheWayEmail(to, name);
    const byName = await nameOf(client, auth);
    return { job, news, message, byName, noteId: await recordCustomerEmail(client, companyId, id, 'visit') };
  });
  try {
    await mailer.send(message);
  } catch (err) {
    console.error('Could not email a customer about a visit', err);
    await forgetCustomerEmail(pool, companyId, noteId);
    throw emailFailed();
  }
  return withTransaction(async (client) => {
    const current = await repo.findById(client, companyId, id, vis, { forUpdate: true });
    if (!current) throw notFound('Job');
    await record(client, companyId, id, {
      byName,
      action: 'emailed',
      changes: [{ field: 'email', from: null, to: news ?? 'on_the_way' }],
    });
    // Someone may have changed the customer while the email was on its way.
    if (current.customerId !== job.customerId) return presentOne(client, auth, current);
    const at = new Date();
    const told = news !== 'cancelled';
    const emailed = news
      ? {
          visitEmailedAt: at,
          visitEmailedStart: told ? job.scheduledStart : null,
          visitEmailedEnd: told ? job.scheduledEnd : null,
        }
      : { onTheWayEmailedAt: at };
    return presentOne(client, auth, (await repo.update(client, companyId, id, emailed))!);
  });
}

export async function remove(auth: AuthContext, id: string) {
  const photoIds = await withTransaction(async (client) => {
    // Locked so no photo is added between reading them and deleting the job.
    if (!(await repo.findById(client, auth.companyId, id, {}, { forUpdate: true }))) throw notFound('Job');
    if (await wasPaidOn(client, auth.companyId, id)) {
      throw conflict('A contractor was paid for this job. Cancel the job instead, or mark the pay as not paid first');
    }
    const ids = await photos.idsIn(client, auth.companyId, { in: 'job', id });
    await repo.remove(client, auth.companyId, id);
    return ids;
  });
  removePhotoFiles(auth.companyId, photoIds);
  return { id, deleted: true as const };
}
