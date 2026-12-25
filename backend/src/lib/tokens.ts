import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.ts';
import { isRole, type AuthContext } from '../auth/roles.ts';
import { AppError, unauthorized } from './errors.ts';

const ALGORITHM = 'HS256';
const ISSUER = 'muster-api';

export function signAccessToken(ctx: AuthContext): string {
  return jwt.sign({ cid: ctx.companyId, role: ctx.role }, env.jwtAccessSecret, {
    algorithm: ALGORITHM,
    subject: ctx.userId,
    issuer: ISSUER,
    expiresIn: env.accessTokenTtlSeconds,
  });
}

/** Verifies signature, algorithm, issuer, and expiry. Throws 401 on any failure. */
export function verifyAccessToken(token: string): AuthContext {
  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.jwtAccessSecret, { algorithms: [ALGORITHM], issuer: ISSUER });
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Access token expired');
    }
    throw unauthorized('Invalid access token');
  }
  if (
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    typeof payload.cid !== 'string' ||
    !isRole(payload.role)
  ) {
    throw unauthorized('Invalid access token');
  }
  return { userId: payload.sub, companyId: payload.cid, role: payload.role };
}

/** Opaque token: 32 random bytes. Only its SHA-256 hash is stored. */
export function generateOpaqueToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashOpaqueToken(token) };
}

export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export const generateRefreshToken = generateOpaqueToken;
export const hashRefreshToken = hashOpaqueToken;
