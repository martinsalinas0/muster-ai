import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { roleParams, updateAccessSchemas } from './customer-access.schemas.ts';
import * as service from './customer-access.service.ts';

export const customerAccessRouter = Router();

customerAccessRouter.use(authenticate, requirePermission('customer_access:manage'));

customerAccessRouter.get('/', async (req, res) => {
  ok(res, await service.get(getAuth(req)));
});

customerAccessRouter.patch('/:role', async (req, res) => {
  const { role } = parse(roleParams, req.params);
  ok(res, await service.update(getAuth(req), role, parse(updateAccessSchemas[role], req.body)));
});
