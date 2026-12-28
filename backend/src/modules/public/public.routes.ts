import { Router } from 'express';
import { z } from 'zod';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authRateLimiter } from '../../middleware/rate-limit.ts';
import { revisionShape } from '../quotes/quotes.schemas.ts';
import { QUOTE_ANSWERS } from '../quotes/quotes.service.ts';
import { accessRequestSchema } from '../company-requests/company-requests.schemas.ts';
import { getInvitation, requestAccess } from '../company-requests/company-requests.service.ts';
import { publicWorkRequestSchema, requestCodeSchema } from '../work-requests/work-requests.schemas.ts';
import { sendPicture } from '../photos/photos.routes.ts';
import * as service from './public.service.ts';

// The token comes in the body, so it never ends up in a server log.
const tokenShape = { token: z.string().min(1).max(200) };
const tokenSchema = z.strictObject(tokenShape);
const reportPhotoSchema = z.strictObject({ ...tokenShape, index: z.number().int().min(0) });
const answerSchema = z.strictObject({ ...tokenShape, ...revisionShape });

export interface PublicLimits {
  limit: number;
  windowMs: number;
  /** Work requests, and requests to use Muster, sent from one address in an hour. */
  requestLimit: number;
}

/** What works without a login: private links from emails, and asking a company for work or for access to Muster. */
export function publicRouter(options: PublicLimits) {
  const router = Router();
  router.use(authRateLimiter(options));

  router.post('/invoice', async (req, res) => {
    ok(res, await service.getInvoice(parse(tokenSchema, req.body).token));
  });

  router.post('/quote', async (req, res) => {
    ok(res, await service.getQuote(parse(tokenSchema, req.body).token));
  });

  router.post('/job-report', async (req, res) => {
    ok(res, await service.getJobReport(parse(tokenSchema, req.body).token));
  });

  router.post('/job-report/photo', async (req, res) => {
    const { token, index } = parse(reportPhotoSchema, req.body);
    sendPicture(res, await service.getJobReportPhoto(token, index));
  });

  for (const answer of QUOTE_ANSWERS) {
    router.post(`/quote/${answer}`, async (req, res) => {
      const { token, revision } = parse(answerSchema, req.body);
      ok(res, await service.answerQuote(token, answer, revision));
    });
  }

  router.post('/request/form', async (req, res) => {
    ok(res, await service.getRequestForm(parse(requestCodeSchema, req.body).code));
  });

  router.post(
    '/request',
    // A form that is refused, for example for a missing name, does not count.
    authRateLimiter({ limit: options.requestLimit, windowMs: 60 * 60 * 1000, skipFailedRequests: true }),
    async (req, res) => {
      created(res, await service.requestWork(parse(publicWorkRequestSchema, req.body)));
    },
  );

  router.post(
    '/access-request',
    authRateLimiter({ limit: options.requestLimit, windowMs: 60 * 60 * 1000, skipFailedRequests: true }),
    async (req, res) => {
      created(res, await requestAccess(parse(accessRequestSchema, req.body)));
    },
  );

  router.post('/invitation', async (req, res) => {
    ok(res, await getInvitation(parse(tokenSchema, req.body).token));
  });

  return router;
}
