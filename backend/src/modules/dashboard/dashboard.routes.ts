import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { dashboardSchema } from './dashboard.schemas.ts';
import * as service from './dashboard.service.ts';

export const dashboardRouter = Router();

dashboardRouter.use(authenticate);

dashboardRouter.get('/', requirePermission('dashboard:read'), async (req, res) => {
  const { timeZone } = parse(dashboardSchema, req.query);
  ok(res, await service.get(getAuth(req), timeZone));
});
