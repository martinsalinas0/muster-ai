import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { runInBackground } from '../../lib/background.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, emailFailed, forbidden, notFound, tooManyResetLinks } from '../../lib/errors.ts';
import { toName } from '../../lib/names.ts';
import { hashPassword } from '../../lib/passwords.ts';
import { emailChangedEmail, passwordChangedEmail, resetLinkEmail } from '../auth/auth.emails.ts';
import {
  deleteResetToken,
  findUserById,
  insertUser,
  isLoginActive,
  lockUser,
  type UserRow,
} from '../auth/auth.repo.ts';
import { applyEmail, applyPassword, issueResetToken } from '../auth/credentials.ts';
import { isUniqueViolation, linkUser, lockPerson, type LoginlessTable } from './users.repo.ts';
import type { AccountInput } from './users.schemas.ts';

// What an owner may do with the logins of their company's people. An owner's
// login, including the caller's own, can only be changed through /auth, which
// asks for the current password.

function assertManaged(user: UserRow | undefined): UserRow {
  if (!user) throw notFound('User');
  if (user.role === 'owner') throw forbidden("An owner's login can only be changed by that owner");
  return user;
}

const lockManagedUser = async (db: Queryable, auth: AuthContext, id: string) =>
  assertManaged(await lockUser(db, auth.companyId, id));

/** A person's login. Their contact email may differ from the login email. */
export async function getLogin(auth: AuthContext, id: string) {
  const user = assertManaged(await findUserById(pool, auth.companyId, id));
  return { id, email: user.email, role: user.role };
}

const PEOPLE = {
  customers: { role: 'customer', label: 'Customer' },
  contractors: { role: 'contractor', label: 'Contractor' },
} as const;

/** Gives a login to a customer or contractor who has none. */
export async function createLogin(auth: AuthContext, table: LoginlessTable, id: string, input: AccountInput) {
  const { role, label } = PEOPLE[table];
  const passwordHash = await hashPassword(input.password);
  try {
    await withTransaction(async (client) => {
      const person = await lockPerson(client, auth.companyId, table, id);
      if (!person) throw notFound(label);
      if (person.user_id) throw conflict(`${label} already has a login`);
      if (!person.is_active) throw conflict('This person has been deactivated');
      const user = await insertUser(client, auth.companyId, {
        email: input.email,
        passwordHash,
        role,
        ...toName(person),
      });
      await linkUser(client, auth.companyId, table, id, user.id);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Email is already registered');
    throw err;
  }
}

/** Emails the person a reset link. Reports a failure so the owner can act. */
export async function sendResetLink(auth: AuthContext, id: string) {
  const { user, issued } = await withTransaction(async (client) => {
    const user = await lockManagedUser(client, auth, id);
    if (!(await isLoginActive(client, auth.companyId, id))) throw conflict('This person has been deactivated');
    const issued = await issueResetToken(client, user);
    if (!issued) throw tooManyResetLinks();
    return { user, issued };
  });
  try {
    await mailer.send(resetLinkEmail(user.email, issued.token));
  } catch (err) {
    console.error('Could not send a reset link', err);
    // An email that never left must not count towards the hourly limit.
    await deleteResetToken(pool, auth.companyId, issued.id);
    throw emailFailed();
  }
  return { id, resetLinkSent: true as const };
}

export async function setEmail(auth: AuthContext, id: string, email: string) {
  const previous = await withTransaction(async (client) => {
    const user = await lockManagedUser(client, auth, id);
    if (user.email === email) return null;
    await applyEmail(client, user, email);
    return user.email;
  });
  if (previous) runInBackground('email changed notice', () => mailer.send(emailChangedEmail(previous, 'owner')));
  return { id, email };
}

export async function setPassword(auth: AuthContext, id: string, password: string) {
  const passwordHash = await hashPassword(password);
  const user = await withTransaction(async (client) =>
    applyPassword(client, await lockManagedUser(client, auth, id), passwordHash),
  );
  runInBackground('password changed notice', () => mailer.send(passwordChangedEmail(user.email, 'owner')));
  return { id, passwordChanged: true as const };
}
