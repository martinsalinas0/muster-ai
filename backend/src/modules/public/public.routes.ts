import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authRateLimiter } from '../../middleware/rate-limit.ts';
import * as service from './public.service.ts';

// The token comes in the body, so it never ends up in a server log.
const tokenSchema = z.strictObject({ token: z.string().min(1).max(200) });

/** What a customer can do with a private link from an email, without a login. */
export function publicRouter(options: { limit: number; windowMs: number }) {
  const router = Router();
  router.use(authRateLimiter(options));

  router.post('/invoice', async (req, res) => {
    ok(res, await service.getInvoice(parse(tokenSchema, req.body).token));
  });

  return router;
}
