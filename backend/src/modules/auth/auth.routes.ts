import { Router, type CookieOptions, type Response } from 'express';
import { env } from '../../config/env.ts';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth } from '../../middleware/authenticate.ts';
import { authRateLimiter } from '../../middleware/rate-limit.ts';
import { loginSchema, registerSchema } from './auth.schemas.ts';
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

export function authRouter(options: { rateLimit: { limit: number; windowMs: number } }) {
  const router = Router();
  const limiter = authRateLimiter(options.rateLimit);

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

  router.post('/refresh', limiter, async (req, res) => {
    try {
      const { refreshToken, ...session } = await service.refresh(readRefreshCookie(req.cookies));
      setRefreshCookie(res, refreshToken);
      ok(res, session);
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  });

  router.post('/logout', limiter, async (req, res) => {
    await service.logout(readRefreshCookie(req.cookies));
    clearRefreshCookie(res);
    ok(res, { loggedOut: true });
  });

  router.get('/me', authenticate, async (req, res) => {
    ok(res, await service.me(getAuth(req)));
  });

  return router;
}
