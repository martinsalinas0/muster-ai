import { env } from '../../config/env.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { accountDisabled, conflict, unauthorized } from '../../lib/errors.ts';
import { burnPasswordCheck, hashPassword, verifyPassword } from '../../lib/passwords.ts';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../../lib/tokens.ts';
import * as repo from './auth.repo.ts';
import { isUniqueViolation } from '../users/users.repo.ts';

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

/** Creates a company and its owner in one transaction and starts a session. */
export async function register(input: { companyName: string; name: string; email: string; password: string }) {
  const passwordHash = await hashPassword(input.password);
  try {
    return await withTransaction(async (client) => {
      const company = await repo.insertCompany(client, input.companyName);
      const user = await repo.insertUser(client, company.id, {
        email: input.email,
        passwordHash,
        role: 'owner',
        name: input.name,
      });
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
  // Checked only after the password, so a wrong guess never reveals the state.
  if (!(await repo.isLoginActive(pool, user.company_id, user.id))) throw accountDisabled();
  const company = await repo.findCompany(pool, user.company_id);
  const { refreshTokenId: _, ...session } = await createSession(pool, user, null);
  return { ...session, company };
}

type RefreshOutcome = { kind: 'ok'; session: Session } | { kind: 'reused' } | { kind: 'disabled' } | { kind: 'invalid' };

/**
 * Rotates a refresh token. The presented token is revoked and replaced by a
 * new one in the same family. Presenting a token that was already rotated
 * or revoked is treated as theft: every session of that user is revoked.
 */
export async function refresh(presented: string | undefined): Promise<Session> {
  if (!presented) throw unauthorized('Refresh token missing');
  const outcome = await withTransaction<RefreshOutcome>(async (client) => {
    const row = await repo.findRefreshTokenForUpdate(client, hashRefreshToken(presented));
    if (!row) return { kind: 'invalid' };

    if (row.revoked_at) {
      // Commit the revocation, then report failure outside the transaction.
      await repo.revokeAllUserRefreshTokens(client, row.company_id, row.user_id);
      return { kind: 'reused' };
    }
    if (row.expires_at.getTime() <= Date.now()) {
      await repo.revokeRefreshToken(client, row.company_id, row.id);
      return { kind: 'invalid' };
    }

    const user = await repo.findUserById(client, row.company_id, row.user_id);
    if (!user) return { kind: 'invalid' };
    // Deactivation revokes sessions; this catches a login that raced with it.
    if (!(await repo.isLoginActive(client, row.company_id, user.id))) {
      await repo.revokeRefreshToken(client, row.company_id, row.id);
      return { kind: 'disabled' };
    }

    const { refreshTokenId, ...session } = await createSession(client, user, row.family_id);
    await repo.markRefreshTokenRotated(client, row.company_id, row.id, refreshTokenId);
    return { kind: 'ok', session };
  });

  if (outcome.kind === 'ok') return outcome.session;
  if (outcome.kind === 'reused') throw unauthorized('Refresh token reuse detected; all sessions revoked');
  if (outcome.kind === 'disabled') throw accountDisabled();
  throw unauthorized('Invalid refresh token');
}

/** Revokes the presented refresh token. Always succeeds. */
export async function logout(presented: string | undefined): Promise<void> {
  if (!presented) return;
  await withTransaction(async (client) => {
    const row = await repo.findRefreshTokenForUpdate(client, hashRefreshToken(presented));
    if (row) await repo.revokeRefreshToken(client, row.company_id, row.id);
  });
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
