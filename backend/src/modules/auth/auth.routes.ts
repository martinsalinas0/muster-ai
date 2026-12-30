import { Router, type CookieOptions, type Response } from 'express';
import { env } from '../../config/env.ts';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { authRateLimiter } from '../../middleware/rate-limit.ts';
import {
  changeEmailSchema,
  changePasswordSchema,
  confirmEmailSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  renameSchema,
  resetPasswordSchema,
} from './auth.schemas.ts';
import { updateCompanySchema } from '../company/company.schemas.ts';
import * as company from '../company/company.service.ts';
import * as service from './auth.service.ts';

export const REFRESH_COOKIE = 'muster_rt';

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'strict',
  path: '/auth',
};

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions, maxAge: env.refreshTokenTtlDays * 86_400_000 });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, cookieOptions);
}

function readRefreshCookie(cookies: unknown): string | undefined {
  const value = (cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : undefined;
}

export function authRouter(options: { rateLimit: { limit: number; refreshLimit: number; windowMs: number } }) {
  const router = Router();
  const { limit, refreshLimit, windowMs } = options.rateLimit;
  const limiter = authRateLimiter({ limit, windowMs });
  // Every page load refreshes, so these must not use up the login limit.
  const sessionLimiter = authRateLimiter({ limit: refreshLimit, windowMs });

  router.post('/register', limiter, async (req, res) => {
    const input = parse(registerSchema, req.body);
    const { refreshToken, ...session } = await service.register(input);
    setRefreshCookie(res, refreshToken);
    created(res, session);
  });

  router.post('/login', limiter, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const { refreshToken, ...session } = await service.login(input);
    setRefreshCookie(res, refreshToken);
    ok(res, session);
  });

  router.post('/refresh', sessionLimiter, async (req, res) => {
    try {
      const { refreshToken, ...session } = await service.refresh(readRefreshCookie(req.cookies));
      setRefreshCookie(res, refreshToken);
      ok(res, session);
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  });

  router.post('/logout', sessionLimiter, async (req, res) => {
    await service.logout(readRefreshCookie(req.cookies));
    clearRefreshCookie(res);
    ok(res, { loggedOut: true });
  });

  router.post('/forgot-password', limiter, (req, res) => {
    service.forgotPassword(parse(forgotPasswordSchema, req.body).email);
    ok(res, { message: 'If that email has a login, a reset link is on its way' });
  });

  router.post('/reset-password', limiter, async (req, res) => {
    await service.resetPassword(parse(resetPasswordSchema, req.body));
    ok(res, { passwordChanged: true });
  });

  router.post('/change-password', limiter, authenticate, async (req, res) => {
    const input = parse(changePasswordSchema, req.body);
    const { refreshToken, ...session } = await service.changePassword(getAuth(req), input);
    setRefreshCookie(res, refreshToken);
    ok(res, session);
  });

  router.post('/change-email', limiter, authenticate, async (req, res) => {
    await service.requestEmailChange(getAuth(req), parse(changeEmailSchema, req.body));
    ok(res, { linkSent: true });
  });

  router.post('/confirm-email', limiter, async (req, res) => {
    await service.confirmEmail(parse(confirmEmailSchema, req.body));
    ok(res, { emailChanged: true });
  });

  router.get('/me', authenticate, async (req, res) => {
    ok(res, await service.me(getAuth(req)));
  });

  router.patch('/me', authenticate, requirePermission('users:rename_self'), async (req, res) => {
    ok(res, await service.renameSelf(getAuth(req), parse(renameSchema, req.body)));
  });

  router.get('/company', authenticate, requirePermission('company:update'), async (req, res) => {
    ok(res, await company.get(getAuth(req)));
  });

  router.patch('/company', authenticate, requirePermission('company:update'), async (req, res) => {
    ok(res, await company.update(getAuth(req), parse(updateCompanySchema, req.body)));
  });

  return router;
}
