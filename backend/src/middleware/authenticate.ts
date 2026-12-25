import type { Request, RequestHandler } from 'express';
import type { AuthContext } from '../auth/roles.ts';
import { scopeFor, type Permission, type Scope } from '../auth/permissions.ts';
import { forbidden, unauthorized } from '../lib/errors.ts';
import { verifyAccessToken } from '../lib/tokens.ts';

/** Requires `Authorization: Bearer <access token>` and sets req.auth. */
export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.get('authorization');
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  if (!match?.[1]) throw unauthorized();
  req.auth = verifyAccessToken(match[1]);
  next();
};

/** The verified caller. Only valid on routes behind `authenticate`. */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

/** Rejects with 403 unless the caller's role has the permission. */
export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!scopeFor(getAuth(req).role, permission)) throw forbidden();
    next();
  };
}

/** The caller's scope for a permission; throws 403 if none. */
export function requireScope(req: Request, permission: Permission): Scope {
  const scope = scopeFor(getAuth(req).role, permission);
  if (!scope) throw forbidden();
  return scope;
}
