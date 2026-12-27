import { Router, type RequestHandler } from 'express';
import { pool } from '../../db/pool.ts';
import { notFound } from '../../lib/errors.ts';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth } from '../../middleware/authenticate.ts';
import { isOperator } from './company-requests.repo.ts';
import {
  inviteCompanySchema,
  listCompanyRequestsSchema,
  updateCompanyRequestSchema,
} from './company-requests.schemas.ts';
import * as service from './company-requests.service.ts';

/** Everyone else gets the answer for an address that does not exist. */
const requireOperator: RequestHandler = async (req, _res, next) => {
  if (!(await isOperator(pool, getAuth(req).userId))) throw notFound('Route');
  next();
};

/** For whoever runs Muster, not for the companies that use it. */
export const companyRequestsRouter = Router();

companyRequestsRouter.use(authenticate, requireOperator);

companyRequestsRouter.get('/', async (req, res) => {
  ok(res, await service.list(parse(listCompanyRequestsSchema, req.query)));
});

companyRequestsRouter.post('/', async (req, res) => {
  created(res, await service.inviteByEmail(parse(inviteCompanySchema, req.body).email));
});

companyRequestsRouter.get('/:id', async (req, res) => {
  ok(res, await service.get(parse(idParams, req.params).id));
});

companyRequestsRouter.patch('/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(id, parse(updateCompanyRequestSchema, req.body).status));
});

companyRequestsRouter.post('/:id/invite', async (req, res) => {
  ok(res, await service.invite(parse(idParams, req.params).id));
});

companyRequestsRouter.delete('/:id', async (req, res) => {
  ok(res, await service.remove(parse(idParams, req.params).id));
});
