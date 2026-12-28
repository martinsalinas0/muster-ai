import { Router } from 'express';
import { forbidden } from '../../lib/errors.ts';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { listOwnPaySchema, listPaySchema, paidSchema } from './contractor-pay.schemas.ts';
import * as service from './contractor-pay.service.ts';

/** What every contractor is owed. The amounts are set as costs, on the job. */
export const contractorPayRouter = Router();

contractorPayRouter.use(authenticate);

contractorPayRouter.get('/', async (req, res) => {
  if (requireScope(req, 'contractor_pay:read') !== 'all') throw forbidden();
  ok(res, await service.list(getAuth(req), parse(listPaySchema, req.query)));
});

contractorPayRouter.put('/paid', requirePermission('contractor_pay:manage'), async (req, res) => {
  const { ids, paidOn } = parse(paidSchema, req.body);
  ok(res, await service.setPaid(getAuth(req), ids, paidOn));
});

/** Mounted at /my/pay: a contractor's own, to look at. */
export const myPayRouter = Router();

myPayRouter.use(authenticate);

myPayRouter.get('/', async (req, res) => {
  if (requireScope(req, 'contractor_pay:read') !== 'own') throw forbidden();
  ok(res, await service.listOwn(getAuth(req), parse(listOwnPaySchema, req.query)));
});
