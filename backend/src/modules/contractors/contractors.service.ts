import { pool, withTransaction } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { assertStillNamed, changesName } from '../../lib/names.ts';
import { paginated } from '../../lib/pagination.ts';
import { hashPassword } from '../../lib/passwords.ts';
import { paperKey, removeFiles } from '../../lib/photo-storage.ts';
import { insertUser, revokeAllUserRefreshTokens } from '../auth/auth.repo.ts';
import { deleteUser, isUniqueViolation, lockPerson, renameUser } from '../users/users.repo.ts';
import { isOwed } from '../contractor-pay/contractor-pay.repo.ts';
import { remove as removePapers } from '../papers/papers.repo.ts';
import * as repo from './contractors.repo.ts';
import type { CreateContractorInput, ListContractorsInput, UpdateContractorInput } from './contractors.schemas.ts';

const visibility = (auth: AuthContext, scope: Scope): repo.Visibility =>
  scope === 'own' ? { onlyUserId: auth.userId } : {};

/** Notes are internal to the company: a contractor never sees their own. They get their papers from /my/papers. */
function present(contractor: repo.Contractor, scope: Scope): Omit<repo.Contractor, 'notes' | 'expiries'> {
  if (scope === 'all') return contractor;
  const { notes: _, expiries: __, ...visible } = contractor;
  return visible;
}

/** Turns a duplicate email into a 409 that says which email clashed. */
function mapDuplicate(err: unknown): unknown {
  if (isUniqueViolation(err, repo.EMAIL_CONSTRAINT)) return conflict('A contractor with this email already exists');
  if (isUniqueViolation(err)) return conflict('Email is already registered');
  return err;
}

export async function list(auth: AuthContext, scope: Scope, q: ListContractorsInput) {
  const { items, total } = await repo.list(pool, auth.companyId, q, visibility(auth, scope));
  return paginated(
    items.map((c) => present(c, scope)),
    q,
    total,
  );
}

export async function get(auth: AuthContext, scope: Scope, id: string) {
  const contractor = await repo.findById(pool, auth.companyId, id, visibility(auth, scope));
  if (!contractor) throw notFound('Contractor');
  return present(contractor, scope);
}

/** Creates a contractor, optionally with a contractor login, in one transaction. */
export async function create(auth: AuthContext, input: CreateContractorInput) {
  const { account, ...fields } = input;
  const name = {
    firstName: fields.firstName,
    lastName: fields.lastName,
    businessName: fields.businessName ?? null,
  };
  const passwordHash = account ? await hashPassword(account.password) : null;
  try {
    return await withTransaction(async (client) => {
      let userId: string | null = null;
      if (account && passwordHash) {
        const user = await insertUser(client, auth.companyId, {
          email: account.email,
          passwordHash,
          role: 'contractor',
          ...name,
        });
        userId = user.id;
      }
      return repo.insert(client, auth.companyId, {
        userId,
        ...name,
        email: fields.email,
        phone: fields.phone ?? null,
        trade: fields.trade ?? null,
        notes: fields.notes ?? null,
      });
    });
  } catch (err) {
    throw mapDuplicate(err);
  }
}

/** Updates a contractor. Deactivating also ends all of their sessions. */
export async function update(auth: AuthContext, id: string, input: UpdateContractorInput) {
  try {
    return await withTransaction(async (client) => {
      const renaming = changesName(input);
      const current = renaming && (await lockPerson(client, auth.companyId, 'contractors', id));
      if (current) assertStillNamed(current, input, true);
      const contractor = await repo.update(client, auth.companyId, id, input);
      if (!contractor) throw notFound('Contractor');
      if (renaming && contractor.userId) {
        await renameUser(client, auth.companyId, contractor.userId, contractor);
      }
      if (input.isActive === false && contractor.userId) {
        await revokeAllUserRefreshTokens(client, auth.companyId, contractor.userId);
      }
      return contractor;
    });
  } catch (err) {
    throw mapDuplicate(err);
  }
}

/** Deletes a contractor and its login. Their jobs keep no contractor. Refused while they are still owed money. */
export async function remove(auth: AuthContext, id: string) {
  const files = await withTransaction(async (client) => {
    // Held first, so no paper is added in between.
    if (!(await lockPerson(client, auth.companyId, 'contractors', id))) throw notFound('Contractor');
    if (await isOwed(client, auth.companyId, id)) {
      throw conflict('This contractor still has unpaid pay. Mark it as paid, or delete it on the job, first');
    }
    const papers = await removePapers(client, auth.companyId, id, null);
    const deleted = await repo.remove(client, auth.companyId, id);
    if (!deleted) throw notFound('Contractor');
    if (deleted.user_id) await deleteUser(client, auth.companyId, deleted.user_id);
    return papers.files;
  });
  removeFiles(files.map((file) => paperKey(auth.companyId, file.id, file.type)));
  return { id, deleted: true as const };
}
