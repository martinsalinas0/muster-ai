import { env } from '../../config/env.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { runInBackground } from '../../lib/background.ts';
import { mailer } from '../../lib/email.ts';
import {
  accountDisabled,
  conflict,
  emailFailed,
  invalidEmailLink,
  invalidInvitation,
  invalidPassword,
  invalidResetToken,
  tooManyEmailLinks,
  unauthorized,
  validationError,
} from '../../lib/errors.ts';
import { burnPasswordCheck, hashPassword, verifyPassword } from '../../lib/passwords.ts';
import { generateRefreshToken, hashOpaqueToken, hashRefreshToken, signAccessToken } from '../../lib/tokens.ts';
import { confirmEmailEmail, emailChangedEmail, passwordChangedEmail, resetLinkEmail } from './auth.emails.ts';
import * as repo from './auth.repo.ts';
import { findInvitation, markJoined } from '../company-requests/company-requests.repo.ts';
import { applyEmail, applyPassword, issueEmailChange, issueResetToken } from './credentials.ts';
import { isUniqueViolation, renameUser } from '../users/users.repo.ts';

export interface Session {
  user: repo.PublicUser;
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
}

async function createSession(
  db: Queryable,
  user: repo.UserRow,
  familyId: string | null,
): Promise<Session & { refreshTokenId: string }> {
  const { token, hash } = generateRefreshToken();
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 86_400_000);
  const { id } = await repo.insertRefreshToken(db, user.company_id, {
    userId: user.id,
    tokenHash: hash,
    familyId,
    expiresAt,
  });
  return {
    user: repo.toPublicUser(user),
    accessToken: signAccessToken({ userId: user.id, companyId: user.company_id, role: user.role }),
    accessTokenExpiresIn: env.accessTokenTtlSeconds,
    refreshToken: token,
    refreshTokenId: id,
  };
}

/**
 * Creates the company of an invitation and its owner in one transaction, and
 * starts a session. The owner's login is the email the link was sent to.
 */
export async function register(input: {
  token: string;
  companyName: string;
  firstName: string;
  lastName: string;
  password: string;
}) {
  const tokenHash = hashOpaqueToken(input.token);
  // Checked first so a made-up token does not cost a password hash.
  if (!(await findInvitation(pool, tokenHash))) throw invalidInvitation();
  const passwordHash = await hashPassword(input.password);
  try {
    return await withTransaction(async (client) => {
      // Held until the end, so one link never makes two companies.
      const invitation = await findInvitation(client, tokenHash, { forUpdate: true });
      if (!invitation) throw invalidInvitation();
      const company = await repo.insertCompany(client, input.companyName);
      const user = await repo.insertUser(client, company.id, {
        email: invitation.email,
        passwordHash,
        role: 'owner',
        firstName: input.firstName,
        lastName: input.lastName,
      });
      await markJoined(client, invitation.id, company.id);
      const { refreshTokenId: _, ...session } = await createSession(client, user, null);
      return { ...session, company };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Email is already registered');
    throw err;
  }
}

export async function login(input: { email: string; password: string }) {
  const user = await repo.findUserByEmail(pool, input.email);
  if (!user) {
    await burnPasswordCheck(input.password);
    throw unauthorized('Invalid email or password');
  }
  if (!(await verifyPassword(input.password, user.password_hash))) {
    throw unauthorized('Invalid email or password');
  }
  return withTransaction(async (client) => {
    const current = await repo.lockUser(client, user.company_id, user.id);
    // The password or email may have changed while this one was being checked.
    if (!current || current.password_hash !== user.password_hash || current.email !== user.email) {
      throw unauthorized('Invalid email or password');
    }
    // Checked only after the password, so a wrong guess never reveals the state.
    if (!(await repo.isLoginActive(client, current.company_id, current.id))) throw accountDisabled();
    const company = await repo.findCompany(client, current.company_id);
    const { refreshTokenId: _, ...session } = await createSession(client, current, null);
    return { ...session, company };
  });
}

/** How long a replaced refresh token still works. See wasJustRotated. */
export const REFRESH_GRACE_SECONDS = 10;

type RefreshOutcome = { kind: 'ok'; session: Session } | { kind: 'reused' } | { kind: 'disabled' } | { kind: 'invalid' };

/**
 * Rotates a refresh token. The presented token is revoked and replaced by a
 * new one in the same family. Presenting a token that was already rotated
 * or revoked is treated as theft: every session of that user is revoked.
 * The exception is a token rotated moments ago, whose replacement the browser
 * may never have received.
 */
export async function refresh(presented: string | undefined): Promise<Session> {
  if (!presented) throw unauthorized('Refresh token missing');
  const outcome = await withTransaction<RefreshOutcome>(async (client) => {
    const hash = hashRefreshToken(presented);
    const seen = await repo.findRefreshToken(client, hash);
    if (!seen) return { kind: 'invalid' };
    // Always lock the user before the token, so this cannot deadlock with a
    // password change, then read the token again in case it just changed.
    const user = await repo.lockUser(client, seen.company_id, seen.user_id);
    const row = await repo.findRefreshToken(client, hash, { forUpdate: true });
    if (!user || !row) return { kind: 'invalid' };

    const justRotated =
      row.revoked_at !== null && (await repo.wasJustRotated(client, row.company_id, row.id, REFRESH_GRACE_SECONDS));
    if (row.revoked_at && !justRotated) {
      // Commit the revocation, then report failure outside the transaction.
      await repo.revokeAllUserRefreshTokens(client, row.company_id, row.user_id);
      return { kind: 'reused' };
    }
    if (row.expires_at.getTime() <= Date.now()) {
      await repo.revokeRefreshToken(client, row.company_id, row.id);
      return { kind: 'invalid' };
    }

    // Deactivation revokes sessions; this catches a login that raced with it.
    if (!(await repo.isLoginActive(client, row.company_id, user.id))) {
      await repo.revokeRefreshToken(client, row.company_id, row.id);
      return { kind: 'disabled' };
    }

    const { refreshTokenId, ...session } = await createSession(client, user, row.family_id);
    // Marking it again would restart its grace period.
    if (!justRotated) await repo.markRefreshTokenRotated(client, row.company_id, row.id, refreshTokenId);
    return { kind: 'ok', session };
  });

  if (outcome.kind === 'ok') return outcome.session;
  if (outcome.kind === 'reused') throw unauthorized('Refresh token reuse detected; all sessions revoked');
  if (outcome.kind === 'disabled') throw accountDisabled();
  throw unauthorized('Invalid refresh token');
}

/** Ends the session the presented refresh token belongs to. Always succeeds. */
export async function logout(presented: string | undefined): Promise<void> {
  if (!presented) return;
  await withTransaction(async (client) => {
    const row = await repo.findRefreshToken(client, hashRefreshToken(presented));
    if (!row) return;
    // Waits for a refresh in progress, so the token it creates is revoked too.
    await repo.lockUser(client, row.company_id, row.user_id);
    await repo.revokeRefreshTokenFamily(client, row.company_id, row.family_id);
  });
}

/**
 * Emails a reset link if the address has a usable login. All of it happens
 * after the response, so neither the answer nor its timing reveals whether
 * the address is registered.
 */
export function forgotPassword(email: string): void {
  runInBackground('password reset email', async () => {
    const seen = await repo.findUserByEmail(pool, email);
    if (!seen) return;
    const issued = await withTransaction(async (client) => {
      const user = await repo.lockUser(client, seen.company_id, seen.id);
      if (!user || user.email !== seen.email) return null;
      if (!(await repo.isLoginActive(client, user.company_id, user.id))) return null;
      return issueResetToken(client, user);
    });
    if (issued) await mailer.send(resetLinkEmail(seen.email, issued.token));
  });
}

/** Sets a new password with a reset link's token. Does not log the user in. */
export async function resetPassword(input: { token: string; password: string }): Promise<void> {
  // Checked first so a made-up token does not cost a password hash.
  const token = await repo.findUsableResetToken(pool, hashOpaqueToken(input.token));
  if (!token) throw invalidResetToken();
  const passwordHash = await hashPassword(input.password);
  const user = await withTransaction(async (client) => {
    const locked = await repo.lockUser(client, token.company_id, token.user_id);
    if (!locked || !(await repo.consumeResetToken(client, token.company_id, token.id))) throw invalidResetToken();
    return applyPassword(client, locked, passwordHash);
  });
  runInBackground('password changed notice', () => mailer.send(passwordChangedEmail(user.email, 'self')));
}

/** Checks the caller's current password, then holds their login while it changes. */
async function withOwnLogin<T>(
  auth: Pick<AuthContext, 'companyId' | 'userId'>,
  currentPassword: string,
  work: (client: Queryable, user: repo.UserRow) => Promise<T>,
): Promise<T> {
  const before = await repo.findUserById(pool, auth.companyId, auth.userId);
  if (!before) throw unauthorized('User no longer exists');
  if (!(await verifyPassword(currentPassword, before.password_hash))) throw invalidPassword();
  return withTransaction(async (client) => {
    const user = await repo.lockUser(client, auth.companyId, auth.userId);
    if (!user) throw unauthorized('User no longer exists');
    if (user.password_hash !== before.password_hash) throw invalidPassword();
    if (!(await repo.isLoginActive(client, user.company_id, user.id))) throw accountDisabled();
    return work(client, user);
  });
}

/** Starts a fresh session too, since the change ends all existing ones. */
export async function changePassword(
  auth: AuthContext,
  input: { currentPassword: string; newPassword: string },
): Promise<Session> {
  const session = await withOwnLogin(auth, input.currentPassword, async (client, user) => {
    const updated = await applyPassword(client, user, await hashPassword(input.newPassword));
    const { refreshTokenId: _, ...created } = await createSession(client, updated, null);
    return created;
  });
  runInBackground('password changed notice', () => mailer.send(passwordChangedEmail(session.user.email, 'self')));
  return session;
}

/** Emails a link to the new address. The login stays as it is until the link is used. */
export async function requestEmailChange(auth: AuthContext, input: { currentPassword: string; email: string }): Promise<void> {
  const issued = await withOwnLogin(auth, input.currentPassword, async (client, user) => {
    if (user.email === input.email) {
      throw validationError([{ path: 'email', message: 'This is already your login email' }]);
    }
    if (await repo.findUserByEmail(client, input.email)) throw conflict('Email is already registered');
    const link = await issueEmailChange(client, user, input.email);
    if (!link) throw tooManyEmailLinks();
    return link;
  });
  try {
    await mailer.send(confirmEmailEmail(input.email, issued.token));
  } catch (err) {
    console.error('Could not send a link to confirm an email', err);
    // An email that never left must not count towards the hourly limit.
    await repo.deleteEmailChange(pool, auth.companyId, issued.id);
    throw emailFailed();
  }
}

/**
 * Makes a new address the login email. Asks for the password, because a mistyped
 * address sends the link to a stranger, who could then take over the login.
 */
export async function confirmEmail(input: { token: string; password: string }): Promise<void> {
  const change = await repo.findEmailChange(pool, hashOpaqueToken(input.token));
  if (!change) throw invalidEmailLink();
  const previous = await withOwnLogin(
    { companyId: change.company_id, userId: change.user_id },
    input.password,
    async (client, user) => {
      if (!(await repo.consumeEmailChange(client, change.company_id, change.id))) throw invalidEmailLink();
      await applyEmail(client, user, change.email);
      return user.email;
    },
  );
  runInBackground('email changed notice', () => mailer.send(emailChangedEmail(previous, 'self')));
}

export async function me(auth: AuthContext) {
  const user = await repo.findUserById(pool, auth.companyId, auth.userId);
  if (!user) throw unauthorized('User no longer exists');
  const [company, profile] = await Promise.all([
    repo.findCompany(pool, auth.companyId),
    repo.findProfile(pool, auth.companyId, auth.userId, user.role),
  ]);
  return { user: repo.toPublicUser(user), company, profile };
}

/** Changes the caller's own name. Notes they already wrote keep the old one. */
export async function renameSelf(auth: AuthContext, name: { firstName: string; lastName: string }) {
  await renameUser(pool, auth.companyId, auth.userId, name);
  const user = await repo.findUserById(pool, auth.companyId, auth.userId);
  if (!user) throw unauthorized('User no longer exists');
  return repo.toPublicUser(user);
}
