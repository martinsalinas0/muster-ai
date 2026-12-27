import { randomUUID } from 'node:crypto';
import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { belongsToCompany } from '../../db/tenant.ts';
import { conflict, notFound, unauthorized, validationError } from '../../lib/errors.ts';
import { paginated } from '../../lib/pagination.ts';
import { paperKey, photoStorage, removeFiles, type FileType } from '../../lib/photo-storage.ts';
import { findUserById } from '../auth/auth.repo.ts';
import { isForeignKeyViolation, isUniqueViolation } from '../users/users.repo.ts';
import * as repo from './papers.repo.ts';
import type { CreatePaperInput, ListPapersInput, PaperKind, UpdatePaperInput } from './papers.schemas.ts';

const MAX_PER_CONTRACTOR = 50;

function present(auth: AuthContext, paper: repo.Paper) {
  const { fileId: _, updatedByName, updatedAt, ...shared } = paper;
  // A contractor is not told who keeps their record.
  return auth.role === 'contractor' ? shared : { ...shared, updatedByName, updatedAt };
}

/** A W-9 is only a date, and only a W-9 has that date. */
function checkFields(kind: PaperKind, input: UpdatePaperInput) {
  const wrong = kind === 'w9' ? (['number', 'issuer', 'expiresOn'] as const) : (['receivedOn'] as const);
  const problems = wrong
    .filter((field) => input[field] !== undefined)
    .map((path) => ({ path, message: kind === 'w9' ? 'Not kept for a W-9' : 'Only for a W-9' }));
  if (problems.length > 0) throw validationError(problems);
}

async function nameOf(db: Queryable, { companyId, userId }: AuthContext): Promise<string> {
  const user = await findUserById(db, companyId, userId);
  if (!user) throw unauthorized('User no longer exists');
  return user.name;
}

async function checkContractor(auth: AuthContext, whose: repo.Whose) {
  if ('contractorId' in whose && !(await belongsToCompany(pool, auth.companyId, 'contractors', whose.contractorId))) {
    throw notFound('Contractor');
  }
}

export async function list(auth: AuthContext, whose: repo.Whose, q: ListPapersInput) {
  await checkContractor(auth, whose);
  const { items, total } = await repo.list(pool, auth.companyId, whose, q);
  return paginated(
    items.map((paper) => present(auth, paper)),
    q,
    total,
  );
}

export async function create(auth: AuthContext, contractorId: string, input: CreatePaperInput) {
  checkFields(input.kind, input);
  if (input.kind === 'w9' && !input.receivedOn) throw validationError([{ path: 'receivedOn', message: 'Required' }]);
  await checkContractor(auth, { contractorId });
  if ((await repo.count(pool, auth.companyId, { contractorId })) >= MAX_PER_CONTRACTOR) {
    throw conflict(`There is room for ${MAX_PER_CONTRACTOR} papers here. Delete some first`);
  }
  try {
    const paper = await repo.insert(pool, auth.companyId, contractorId, {
      kind: input.kind,
      number: input.number ?? null,
      issuer: input.issuer ?? null,
      expiresOn: input.expiresOn ?? null,
      receivedOn: input.receivedOn ?? null,
      updatedByName: await nameOf(pool, auth),
    });
    return present(auth, paper);
  } catch (err) {
    if (isUniqueViolation(err, repo.ONE_W9_CONSTRAINT)) throw conflict('This contractor already has a W-9 on file');
    // The contractor was deleted meanwhile.
    if (isForeignKeyViolation(err)) throw notFound('Contractor');
    throw err;
  }
}

/** Changes a paper while holding it, so that a copy is never lost track of. */
async function change(
  auth: AuthContext,
  contractorId: string,
  id: string,
  changesFor: (paper: repo.Paper) => repo.PaperChanges,
) {
  const { before, after } = await withTransaction(async (client) => {
    const before = await repo.findById(client, auth.companyId, { contractorId }, id, { forUpdate: true });
    if (!before) throw notFound('Paper');
    const changes = { ...changesFor(before), updatedByName: await nameOf(client, auth) };
    return { before, after: await repo.update(client, auth.companyId, id, changes) };
  });
  if (before.fileId && before.fileType && before.fileId !== after.fileId) {
    removeFiles([paperKey(auth.companyId, before.fileId, before.fileType)]);
  }
  return present(auth, after);
}

export const update = (auth: AuthContext, contractorId: string, id: string, input: UpdatePaperInput) =>
  change(auth, contractorId, id, (paper) => {
    checkFields(paper.kind, input);
    return input;
  });

/** Judges by the content: the type a browser claims proves nothing. */
function typeOf(body: unknown): { data: Buffer; type: FileType } {
  if (Buffer.isBuffer(body) && body.length > 4) {
    if (body.readUIntBE(0, 3) === 0xffd8ff) return { data: body, type: 'jpeg' };
    if (body.subarray(0, 5).toString('latin1') === '%PDF-') return { data: body, type: 'pdf' };
  }
  throw validationError([{ path: 'file', message: 'Must be a JPEG picture or a PDF' }]);
}

/** A W-9 shows a Social Security number, so a copy of one is never taken. */
function refuseW9(paper: repo.Paper) {
  if (paper.kind === 'w9') throw conflict('Muster never keeps a copy of a W-9');
}

/** Stores the new copy first, so that a copy in the database always has a file. */
export async function putFile(auth: AuthContext, contractorId: string, id: string, body: unknown) {
  const { data, type } = typeOf(body);
  const paper = await repo.findById(pool, auth.companyId, { contractorId }, id);
  if (!paper) throw notFound('Paper');
  refuseW9(paper);
  const fileId = randomUUID();
  const key = paperKey(auth.companyId, fileId, type);
  await photoStorage().save(key, data, type);
  try {
    return await change(auth, contractorId, id, () => ({ fileId, fileType: type }));
  } catch (err) {
    removeFiles([key]);
    throw err;
  }
}

export const removeFile = (auth: AuthContext, contractorId: string, id: string) =>
  change(auth, contractorId, id, () => ({ fileId: null, fileType: null }));

export async function readFile(auth: AuthContext, whose: repo.Whose, id: string): Promise<{ data: Buffer; type: FileType }> {
  const paper = await repo.findById(pool, auth.companyId, whose, id);
  if (!paper?.fileId || !paper.fileType) throw notFound('File');
  const data = await photoStorage().read(paperKey(auth.companyId, paper.fileId, paper.fileType));
  if (!data) throw notFound('File');
  return { data, type: paper.fileType };
}

export async function remove(auth: AuthContext, contractorId: string, id: string) {
  const { count, files } = await repo.remove(pool, auth.companyId, contractorId, id);
  if (count === 0) throw notFound('Paper');
  removeFiles(files.map((file) => paperKey(auth.companyId, file.id, file.type)));
  return { id, deleted: true as const };
}
