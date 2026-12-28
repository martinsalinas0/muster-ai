import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { forgetCustomerEmail, recordCustomerEmail } from '../../lib/customer-emails.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, emailFailed, notFound } from '../../lib/errors.ts';
import { photoKey, photoStorage } from '../../lib/photo-storage.ts';
import { generateOpaqueToken } from '../../lib/tokens.ts';
import { findDetails } from '../company/company.repo.ts';
import { findById as findCustomer } from '../customers/customers.repo.ts';
import { record } from '../jobs/jobs.history.ts';
import { findById as findJob, type Job } from '../jobs/jobs.repo.ts';
import * as jobs from '../jobs/jobs.service.ts';
import { nameOf } from '../users/caller.ts';
import { jobReportEmail } from './job-reports.emails.ts';
import * as repo from './job-reports.repo.ts';

async function completedJob(db: Queryable, companyId: string, jobId: string, lock = false): Promise<Job> {
  const job = await findJob(db, companyId, jobId, {}, { forUpdate: lock });
  if (!job) throw notFound('Job');
  if (job.status !== 'completed') throw conflict('Only a completed job has a report');
  return job;
}

/**
 * What was done, as the customer sees it. Only what someone chose to share, and
 * no ids, prices, or names of who was there. A photo is asked for by its place
 * in the list.
 */
export async function get(companyId: string, jobId: string) {
  const job = await completedJob(pool, companyId, jobId);
  const [company, photos, notes] = await Promise.all([
    findDetails(pool, companyId),
    repo.sharedPhotos(pool, companyId, jobId),
    repo.sharedNotes(pool, companyId, jobId),
  ]);
  const { title, completedAt, serviceAddress, place } = job;
  return {
    company: company!,
    title,
    completedAt,
    placeLabel: place?.label ?? null,
    serviceAddress,
    photos: photos.map(({ caption }) => ({ caption })),
    notes,
  };
}

/** One of the photos, counted from 0. */
export async function readPhoto(companyId: string, jobId: string, index: number): Promise<Buffer> {
  await completedJob(pool, companyId, jobId);
  const photo = (await repo.sharedPhotos(pool, companyId, jobId))[index];
  const data = photo && (await photoStorage().read(photoKey(companyId, photo.id)));
  if (!data) throw notFound('Photo');
  return data;
}

/**
 * Emails the customer a private link, which replaces any earlier one. The
 * sender never learns the address, which the company may have hidden from them.
 */
export async function email(auth: AuthContext, jobId: string) {
  const { companyId } = auth;
  const { token, hash } = generateOpaqueToken();
  const { message, noteId, previous, byName } = await withTransaction(async (client) => {
    const job = await completedJob(client, companyId, jobId, true);
    const to = (await findCustomer(client, companyId, job.customerId))?.email;
    if (!to) throw conflict('This customer has no email address');
    const byName = await nameOf(client, auth);
    const noteId = await recordCustomerEmail(client, companyId, jobId, 'visit');
    const previous = await repo.setLink(client, companyId, jobId, hash);
    const { name } = (await findDetails(client, companyId))!;
    return { message: jobReportEmail(to, name, token), noteId, previous, byName };
  });
  try {
    await mailer.send(message);
  } catch (err) {
    console.error('Could not email a job report', err);
    await repo.restoreLink(pool, companyId, jobId, hash, previous);
    await forgetCustomerEmail(pool, companyId, noteId);
    throw emailFailed();
  }
  await withTransaction(async (client) => {
    if (!(await findJob(client, companyId, jobId, {}, { forUpdate: true }))) throw notFound('Job');
    await repo.markEmailed(client, companyId, jobId, hash);
    await record(client, companyId, jobId, {
      byName,
      action: 'emailed',
      changes: [{ field: 'email', from: null, to: 'report' }],
    });
  });
  return jobs.get(auth, 'all', jobId);
}
