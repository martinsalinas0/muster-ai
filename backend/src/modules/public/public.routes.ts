import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authRateLimiter } from '../../middleware/rate-limit.ts';
import { revisionShape } from '../quotes/quotes.schemas.ts';
import { QUOTE_ANSWERS } from '../quotes/quotes.service.ts';
import * as service from './public.service.ts';

// The token comes in the body, so it never ends up in a server log.
const tokenShape = { token: z.string().min(1).max(200) };
const tokenSchema = z.strictObject(tokenShape);
const answerSchema = z.strictObject({ ...tokenShape, ...revisionShape });

/** What a customer can do with a private link from an email, without a login. */
export function publicRouter(options: { limit: number; windowMs: number }) {
  const router = Router();
  router.use(authRateLimiter(options));

  router.post('/invoice', async (req, res) => {
    ok(res, await service.getInvoice(parse(tokenSchema, req.body).token));
  });

  router.post('/quote', async (req, res) => {
    ok(res, await service.getQuote(parse(tokenSchema, req.body).token));
  });

  for (const answer of QUOTE_ANSWERS) {
    router.post(`/quote/${answer}`, async (req, res) => {
      const { token, revision } = parse(answerSchema, req.body);
      ok(res, await service.answerQuote(token, answer, revision));
    });
  }

  return router;
}
