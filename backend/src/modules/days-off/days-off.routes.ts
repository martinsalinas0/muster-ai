import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { createDaysOffSchema, listDaysOffSchema } from './days-off.schemas.ts';
import * as service from './days-off.service.ts';

export const daysOffRouter = Router();

daysOffRouter.use(authenticate);

daysOffRouter.get('/', requirePermission('days_off:read'), async (req, res) => {
  ok(res, await service.list(getAuth(req), parse(listDaysOffSchema, req.query)));
});

daysOffRouter.post('/', requirePermission('days_off:manage'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createDaysOffSchema, req.body)));
});

daysOffRouter.delete('/:id', requirePermission('days_off:manage'), async (req, res) => {
  ok(res, await service.remove(getAuth(req), parse(idParams, req.params).id));
});
