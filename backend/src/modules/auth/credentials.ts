import type { Queryable } from '../../db/pool.ts';
import { conflict } from '../../lib/errors.ts';
import { generateOpaqueToken } from '../../lib/tokens.ts';
import { isUniqueViolation } from '../users/users.repo.ts';
import { RESET_LINK_TTL_MINUTES } from './auth.emails.ts';
import * as repo from './auth.repo.ts';

// Shared by the self-service endpoints and the owner's. Every function here
// expects a transaction in which the user was read with lockUser.

const MAX_LINKS_PER_HOUR = 3;

/** Ends all sessions and cancels reset links, as any change to a login must. */
async function invalidateAccess(db: Queryable, user: repo.UserRow) {
  await repo.cancelResetTokens(db, user.company_id, user.id);
  await repo.deleteAllUserRefreshTokens(db, user.company_id, user.id);
}

export async function applyPassword(db: Queryable, user: repo.UserRow, passwordHash: string): Promise<repo.UserRow> {
  await repo.setPasswordHash(db, user.company_id, user.id, passwordHash);
  await invalidateAccess(db, user);
  return { ...user, password_hash: passwordHash };
}

export async function applyEmail(db: Queryable, user: repo.UserRow, email: string): Promise<repo.UserRow> {
  try {
    await repo.setEmail(db, user.company_id, user.id, email);
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Email is already registered');
    throw err;
  }
  await invalidateAccess(db, user);
  return { ...user, email };
}

/** Creates a reset token that replaces earlier ones, or null if over the limit. */
export async function issueResetToken(
  db: Queryable,
  user: repo.UserRow,
): Promise<{ id: string; token: string } | null> {
  if ((await repo.countRecentResetTokens(db, user.company_id, user.id)) >= MAX_LINKS_PER_HOUR) return null;
  await repo.deleteOldResetTokens(db, user.company_id, user.id);
  await repo.cancelResetTokens(db, user.company_id, user.id);
  const { token, hash } = generateOpaqueToken();
  const id = await repo.insertResetToken(db, user.company_id, {
    userId: user.id,
    tokenHash: hash,
    ttlMinutes: RESET_LINK_TTL_MINUTES,
  });
  return { id, token };
}
