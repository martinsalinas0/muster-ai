import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { runInBackground } from '../../lib/background.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, emailFailed, forbidden, notFound, tooManyResetLinks } from '../../lib/errors.ts';
import { hashPassword } from '../../lib/passwords.ts';
import { emailChangedEmail, passwordChangedEmail, resetLinkEmail } from '../auth/auth.emails.ts';
import { deleteResetToken, isLoginActive, lockUser, type UserRow } from '../auth/auth.repo.ts';
import { applyEmail, applyPassword, issueResetToken } from '../auth/credentials.ts';

// What an owner may do with the logins of their company's people. An owner's
// login, including the caller's own, can only be changed through /auth, which
// asks for the current password.

async function lockManagedUser(db: Queryable, auth: AuthContext, id: string): Promise<UserRow> {
  const user = await lockUser(db, auth.companyId, id);
  if (!user) throw notFound('User');
  if (user.role === 'owner') throw forbidden("An owner's login can only be changed by that owner");
  return user;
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
