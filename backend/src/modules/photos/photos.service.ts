import { randomUUID } from 'node:crypto';
import { scopeFor, type Scope } from '../../auth/permissions.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { conflict, invalidReference, notFound, unauthorized, validationError } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { photoKey, photoStorage, removePhotoFiles } from '../../lib/photo-storage.ts';
import { findUserById } from '../auth/auth.repo.ts';
import { findById as findJob } from '../jobs/jobs.repo.ts';
import { jobVisibility } from '../jobs/jobs.service.ts';
import { isForeignKeyViolation } from '../users/users.repo.ts';
import * as repo from './photos.repo.ts';
import type { ListPhotosInput, UpdatePhotoInput } from './photos.schemas.ts';

const MAX_PER_JOB = 100;
const MAX_PER_PROFILE = 500;

/** Employees and contractors change only the photos they added themselves. */
const onlyBy = (auth: AuthContext) => (scopeFor(auth.role, 'job_photos:change') === 'all' ? null : auth.userId);

function present(auth: AuthContext, photo: repo.Photo) {
  const { id, caption, uploadedByName, createdAt } = photo;
  const shared = { id, caption, uploadedByName, createdAt };
  // A customer is not told that other photos, or a profile, exist.
  if (auth.role === 'customer') return shared;
  const by = onlyBy(auth);
  return {
    ...shared,
    fromProfile: photo.jobId === null,
    visibleToCustomer: photo.visibleToCustomer,
    canChange: by === null || (photo.jobId !== null && photo.uploadedByUserId === by),
  };
}

/** The photos of a job the caller may see. 404 if the job itself is not theirs. */
async function placeOnJob(db: Queryable, auth: AuthContext, scope: Scope, jobId: string): Promise<repo.Place> {
  if (!(await findJob(db, auth.companyId, jobId, jobVisibility(auth, scope)))) throw notFound('Job');
  return { in: auth.role === 'customer' ? 'jobForCustomer' : 'jobForWorkers', id: jobId };
}

async function profileOf(db: Queryable, auth: AuthContext, customerId: string): Promise<repo.Place> {
  if (!(await belongsToCompany(db, auth.companyId, 'customers', customerId))) throw notFound('Customer');
  return { in: 'profile', id: customerId };
}

async function listIn(auth: AuthContext, place: repo.Place, q: ListPhotosInput) {
  const { items, total } = await repo.list(pool, auth.companyId, place, q);
  return paginated(
    items.map((photo) => present(auth, photo)),
    q,
    total,
  );
}

async function readFrom(auth: AuthContext, place: repo.Place, photoId: string): Promise<Buffer> {
  if (!(await repo.exists(pool, auth.companyId, place, photoId))) throw notFound('Photo');
  const data = await photoStorage().read(photoKey(auth.companyId, photoId));
  if (!data) throw notFound('Photo');
  return data;
}

/** Judges by the content: the type a browser claims proves nothing. */
function checkPicture(body: unknown): Buffer {
  if (!Buffer.isBuffer(body) || body.length < 4 || body.readUIntBE(0, 3) !== 0xffd8ff) {
    throw validationError([{ path: 'photo', message: 'Must be a JPEG picture' }]);
  }
  return body;
}

async function checkRoom(db: Queryable, auth: AuthContext, place: repo.Place) {
  const max = place.in === 'profile' ? MAX_PER_PROFILE : MAX_PER_JOB;
  if ((await repo.count(db, auth.companyId, place)) >= max) {
    throw conflict(`There is room for ${max} photos here. Delete some first`);
  }
}

/** Stores the picture first, so that a photo in the database always has one. */
async function add(auth: AuthContext, place: repo.Place, picture: Buffer, visibleToCustomer: boolean, lock?: Lock) {
  await checkRoom(pool, auth, place);
  const id = randomUUID();
  await photoStorage().save(photoKey(auth.companyId, id), picture);
  try {
    const photo = await withTransaction(async (client) => {
      await lock?.(client);
      await checkRoom(client, auth, place);
      const user = await findUserById(client, auth.companyId, auth.userId);
      if (!user) throw unauthorized('User no longer exists');
      return repo.insert(client, auth.companyId, {
        id,
        customerId: place.in === 'profile' ? place.id : null,
        jobId: place.in === 'profile' ? null : place.id,
        visibleToCustomer,
        uploadedByUserId: user.id,
        uploadedByName: user.name,
      });
    });
    return present(auth, photo);
  } catch (err) {
    removePhotoFiles(auth.companyId, [id]);
    // The customer was deleted meanwhile.
    if (isForeignKeyViolation(err)) throw notFound('Customer');
    throw err;
  }
}
type Lock = (client: Queryable) => Promise<unknown>;

async function change(auth: AuthContext, place: repo.Place, id: string, input: UpdatePhotoInput) {
  const photo = await repo.update(pool, auth.companyId, place, id, input, onlyBy(auth));
  if (!photo) throw notFound('Photo');
  return present(auth, photo);
}

async function removeFrom(auth: AuthContext, place: repo.Place, id: string) {
  if (!(await repo.remove(pool, auth.companyId, place, id, onlyBy(auth)))) throw notFound('Photo');
  removePhotoFiles(auth.companyId, [id]);
  return { id, deleted: true as const };
}

export const listProfile = async (auth: AuthContext, customerId: string, q: ListPhotosInput) =>
  listIn(auth, await profileOf(pool, auth, customerId), q);

export const readProfile = async (auth: AuthContext, customerId: string, id: string) =>
  readFrom(auth, await profileOf(pool, auth, customerId), id);

export async function addToProfile(auth: AuthContext, customerId: string, body: unknown) {
  const picture = checkPicture(body);
  return add(auth, await profileOf(pool, auth, customerId), picture, false);
}

export const changeInProfile = async (auth: AuthContext, customerId: string, id: string, input: UpdatePhotoInput) =>
  change(auth, await profileOf(pool, auth, customerId), id, input);

export const removeFromProfile = async (auth: AuthContext, customerId: string, id: string) =>
  removeFrom(auth, await profileOf(pool, auth, customerId), id);

export const listJob = async (auth: AuthContext, scope: Scope, jobId: string, q: ListPhotosInput) =>
  listIn(auth, await placeOnJob(pool, auth, scope, jobId), q);

export const readJob = async (auth: AuthContext, scope: Scope, jobId: string, id: string) =>
  readFrom(auth, await placeOnJob(pool, auth, scope, jobId), id);

export async function addToJob(auth: AuthContext, scope: Scope, jobId: string, body: unknown, visible: boolean) {
  const picture = checkPicture(body);
  const vis = jobVisibility(auth, scope);
  await placeOnJob(pool, auth, scope, jobId);
  // Checked again once the picture is stored: the job may have changed hands.
  return add(auth, { in: 'job', id: jobId }, picture, visible, async (client) => {
    if (!(await findJob(client, auth.companyId, jobId, vis, { forUpdate: true }))) throw notFound('Job');
  });
}

/** Only photos taken on the job: a profile photo is changed in the profile. */
async function ownJobPlace(auth: AuthContext, jobId: string): Promise<repo.Place> {
  await placeOnJob(pool, auth, scopeFor(auth.role, 'job_photos:read') ?? 'own', jobId);
  return { in: 'job', id: jobId };
}

export const changeOnJob = async (auth: AuthContext, jobId: string, id: string, input: UpdatePhotoInput) =>
  change(auth, await ownJobPlace(auth, jobId), id, input);

export const removeFromJob = async (auth: AuthContext, jobId: string, id: string) =>
  removeFrom(auth, await ownJobPlace(auth, jobId), id);

/** Chooses which photos of the customer's profile the people on the job see. */
export async function attachToJob(auth: AuthContext, jobId: string, photoIds: string[]) {
  await withTransaction(async (client) => {
    const job = await findJob(client, auth.companyId, jobId, {}, { forUpdate: true });
    if (!job) throw notFound('Job');
    if (!(await repo.attach(client, auth.companyId, job, photoIds))) throw invalidReference('photoIds');
  });
  return { photoIds };
}
